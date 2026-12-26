"""Offline MLX generation for model-run.mjs. Each request is a raw runtime chat turn."""
import sys
import os
import json
import re
import platform
import hashlib
import importlib.metadata
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1",
                  HF_HUB_DISABLE_TELEMETRY="1", TOKENIZERS_PARALLELISM="false")

def block_network(event, args):
    if event in {"socket.getaddrinfo", "socket.connect", "socket.sendto"}:
        raise RuntimeError("Network access disabled")

sys.addaudithook(block_network)

from mlx_lm import load, stream_generate
from mlx_lm.sample_utils import make_sampler
import mlx.core as mx

def emit(obj):
    print(json.dumps(obj, ensure_ascii=True), flush=True)

path = Path(sys.argv[1]).resolve(strict=True)
with (path / "model.safetensors").open("rb") as f:
    digest = hashlib.file_digest(f, "sha256").hexdigest()
model, tokenizer = load(path, tokenizer_config={"trust_remote_code": False})
sampler = make_sampler(temp=0.0)
require_first_call = "--tool-first" in sys.argv
emit({"weightsSHA256": digest, "python": platform.python_version(),
      "device": str(mx.default_device()), "packages": {
          name: importlib.metadata.version(name)
          for name in ("mlx", "mlx-lm", "transformers", "tokenizers")
      }, "toolFirst":require_first_call, "temperature": 0, "thinking": False, "maxTokens": 512})

for line in sys.stdin:
    data = json.loads(line)
    tokens = tokenizer.apply_chat_template(data["messages"], tools=data["tools"],
                                          tokenize=True, add_generation_prompt=True,
                                          enable_thinking=False)
    tokens = getattr(tokens, "input_ids", tokens)
    # An optional generic format constraint applies only on a fresh agent's
    # first generation. No action names or arguments are supplied to the decoder.
    prefix = "<tool_call>\n" if require_first_call and data["messages"][-1]["role"] == "user" and data["tools"] else ""
    if prefix:
        tokens = tokens + tokenizer.encode(prefix, add_special_tokens=False)
    generated = [prefix]
    for event in stream_generate(model, tokenizer, tokens, max_tokens=512, sampler=sampler):
        generated.append(event.text)
    response = "".join(generated)
    # Never repair or replay a choice made by the model.
    blocks = re.findall(r"<tool_call>(.*?)</tool_call>", response, re.S)
    content = re.sub(r"<tool_call>.*?</tool_call>", "", response, flags=re.S).strip()
    result = {"inputTokens": len(tokens), "outputTokens": event.generation_tokens,
              "finish": event.finish_reason}
    try:
        if "<think>" in response or "</think>" in response:
            raise ValueError("unexpected reasoning tokens")
        if "<tool_call>" in content or "</tool_call>" in content:
            raise ValueError("incomplete tool syntax")
        parsed = [json.loads(x) for x in blocks]
        if any(not isinstance(x, dict) or not isinstance(x.get("name"), str)
               or not isinstance(x.get("arguments"), dict) for x in parsed):
            raise ValueError("unsupported tool syntax")
        result.update({"calls": parsed, "content": content})
    except ValueError:
        result["error"] = "Malformed model response"
    emit(result)
