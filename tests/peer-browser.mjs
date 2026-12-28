// Reproducible two-site browser integration. The calling host contains only
// peer.mjs + the reference runtime, no example data, site functions or API keys.
//   node tests/peer-browser.mjs             # both sites on loopback
//   node tests/peer-browser.mjs --live      # local caller, public RiskRCA peer
import assert from "node:assert/strict";
import { verify } from "../reviewer/verify.mjs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const {chromium} = require(require.resolve("playwright",
  {paths:[process.cwd(),fileURLToPath(new URL("../../frontend/",import.meta.url))]}));
const live = process.argv.includes("--live");
const servers = [];
const root = new URL("../", import.meta.url);
const publicFiles = new Set(["agent-manifest.json","riskrca.network.json","links.json"]);
const peerFiles = new Set([...publicFiles, "bridge/action-bridge.html","bridge/agent-manifest.json",
  "bridge/bridge-actions.js","protocol-actions.mjs","protocol-dispatch.mjs","protocol-shift.mjs","exchange/audit.mjs","exchange/validator.mjs","evidence.mjs","public-data.mjs"]);
const types = {html:"text/html",json:"application/json",js:"text/javascript",mjs:"text/javascript"};
let fault = "";
const serve = async peer => {
  const server = createServer(async (req,res) => {
    try {
      const path = new URL(req.url, "http://localhost/").pathname.slice(1);
      if (path === "favicon.ico") return res.writeHead(204).end();
      if (peer && !path) {
        res.setHeader("Content-Type","text/html");
        res.setHeader("Referrer-Policy","no-referrer");
        res.setHeader("Content-Security-Policy","default-src 'self'; connect-src " + peer + "; frame-src " + peer);
        return res.end("<!doctype html><meta charset=utf-8><title>Independent caller</title>");
      }
      const runtime = /^runtime\/(?:generated\/)?[\w.-]+\.m?js$/.test(path);
      if (!runtime && !(peer ? path === "peer.mjs" : peerFiles.has(path))) {
        res.writeHead(404).end();
        return;
      }
      const file = peer && !runtime ? "reviewer/" + path : path;
      const archived = ["v6","v8"].includes(fault) && ["agent-manifest.json","riskrca.network.json","bridge/bridge-actions.js"].includes(file);
      let content = await readFile(new URL(archived?"docs/recorded-"+fault+"-graph/"+file.split("/").at(-1):file,root));
      if (publicFiles.has(path)) res.setHeader("Access-Control-Allow-Origin","*");
      if (fault === "graph" && path === "riskrca.network.json") {
        const network = JSON.parse(content);
        network.tools[0].tools.push("unknown_write");
        content = JSON.stringify(network);
      }
      if (fault === "catalog" && path === "bridge/bridge-actions.js") {
        content = content.toString().replace("registerPublicReads(actions);",
          'registerPublicReads({register: tool => actions.register({...tool,effect:"write"})});');
      }
      if (fault === "bridge" && path === "bridge/action-bridge.html") {
        content = "<!doctype html><title>Disconnected</title>";
      }
      res.setHeader("Content-Type",types[path.split(".").at(-1)]);
      res.setHeader("Cache-Control","no-store");
      res.end(content);
    } catch {
      res.writeHead(500).end();
    }
  });
  servers.push(server);
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const hostname = peer ? "localhost" : "127.0.0.1";
  return "http://" + hostname + ":" + server.address().port;
};

let browser;
try {
  const origin = live ? "https://riskrca-open.vercel.app" : await serve();
  const caller = await serve(origin);
  browser = await chromium.launch(process.argv.includes("--chrome") ? {channel:"chrome"} : {});
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", error=>errors.push(error.message));
  page.on("requestfailed", request=>console.warn("Failed",request.url(),request.failure()));
  page.on("console", msg=>{ if(msg.type()==="error") console.warn(msg.text()); });
  page.on("request", request=>{
    const url=new URL(request.url());
    if (![caller,origin].includes(url.origin) || request.method()!=="GET" || request.headers().authorization) {
      errors.push("Unexpected request " + request.method() + " " + url.origin);
    }
    if (url.origin === origin) requests.push(url.pathname);
  });
  await page.goto(caller);
  await page.evaluate(async () => {
    window.review = (await import("./peer.mjs")).runPeer;
    Object.defineProperty(window,"localStorage",{get(){throw new Error("Storage access");}});
    Object.defineProperty(window,"sessionStorage",{get(){throw new Error("Storage access");}});
  });
  const run = options=>page.evaluate(async ({origin,options})=>{
    const decisions=[], steps=[];
    try {
      const result=await window.review({
        origin, id:"mix", threshold:2, ...options,
        consent: info => { decisions.push(info); return options.approve; },
        onStep: step => { steps.push(step); },
      });
      return {result, decisions, steps};
    } catch (error) {
      return {error:error.name, message:error.message, decisions, steps};
    }
  },{origin, options});

  for (const options of [{approve:false},{approve:"yes"},{id:"custom"},{threshold:-1},{threshold:10.5}]) {
    const refused=await run(options);
    assert.ok(["AbortError","RangeError"].includes(refused.error),JSON.stringify(refused));
    assert.equal(refused.steps.length,0);
  }
  assert.equal(requests.length,0,"Nothing contacts the main site before approval");
  console.log("PASS · Invalid inputs and declined consent made zero peer requests");

  for (const [id,threshold,expected] of [["mix",0,"MIX_SHIFT"],["drift",10,"MONITOR"],["partial",2,"INSUFFICIENT"],["offset",2,"MONITOR"],["public",2,"RATE_SHIFT"]]) {
    requests.length=0;
    const {result,steps,decisions,error,message}=await run({id,threshold,approve:true});
    assert.ok(!error,error + " " + message);
    assert.equal(decisions.length,1);
    assert.equal(result.origin,origin);
    assert.equal(result.network,"riskrca");
    assert.deepEqual(result.steps,steps);
    assert.equal(result.production_action_authorized,false);
    const tools=["website_inspect_case","website_verify_evidence"];
    if (id!=="partial") tools.push("website_attribute_change");
    tools.push("website_review_strategy");
    assert.deepEqual(result.tools,tools);
    assert.equal(steps.at(-1).result.verdict,expected);
    const checked = verify(steps,{id,threshold});
    assert.ok(checked.peerOK,JSON.stringify(checked.checks));
    assert.equal(checked.computed.verdict,expected);
    assert.deepEqual(steps.map(s=>s.tool),tools);
    for (const {tool,result,receipt} of steps) {
      assert.equal(receipt.action,origin+"/riskrca#"+tool.slice("website_".length));
      assert.equal(receipt.status,"succeeded");
      assert.deepEqual(receipt.result,result);
      assert.equal(result.id,id);
      assert.equal(result.threshold,threshold);
    }
    for (const file of [...publicFiles,"bridge/action-bridge.html"]) assert.ok(requests.includes("/"+file),file);
    assert.equal(await page.locator("iframe").count(),0);
    console.log("PASS · " + origin + " · " + id + " · " + tools.length + " verified read receipts");
  }
  if (!live) {
    for (fault of ["v6","v8"]) {
      const older=await run({approve:true});
      assert.equal(older.steps.length,4,older.message);
      assert.ok(verify(older.steps,{id:"mix",threshold:2}).peerOK);
      console.log("PASS · "+fault+" bridge and current caller remain compatible");
    }
    for (fault of ["graph","catalog","bridge"]) {
      const response=await run({approve:true,timeoutMs:fault==="bridge"?1000:10000});
      assert.ok(response.error,"Unexpected success with " + fault);
      if (fault==="bridge") assert.equal(response.error,"TimeoutError");
      assert.equal(response.steps.length,0);
      assert.equal(await page.locator("iframe").count(),0);
      console.log("PASS · Rejected " + fault + " fault and cleaned up the frame");
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  for (const server of servers) server.close();
}
