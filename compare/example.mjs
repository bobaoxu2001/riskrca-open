// Synthetic preview only. No network calls.
export const preview=[
  {
    "schema": "riskrca.claim.v2",
    "threshold": 4,
    "rows": [
      {
        "baseline": {
          "n": 14800,
          "rejected": 2072
        },
        "current": {
          "n": 14800,
          "rejected": 2516
        },
        "name": "Queue 1"
      },
      {
        "baseline": {
          "n": 3700,
          "rejected": 259
        },
        "current": {
          "n": 3700,
          "rejected": 666
        },
        "name": "Queue 2"
      }
    ],
    "claim": {
      "delta": 4.6,
      "mix": 0,
      "within": 4.6,
      "verdict": "RATE_SHIFT",
      "action": "REVIEW_RATES",
      "statuses": [
        "MONITOR",
        "REVIEW"
      ],
      "targets": [
        2
      ]
    },
    "production_action_authorized": false
  },
  {
    "schema": "riskrca.claim.v2",
    "threshold": 4,
    "rows": [
      {
        "baseline": {
          "n": 14800,
          "rejected": 2072
        },
        "current": {
          "n": 14800,
          "rejected": 2516
        },
        "name": "Queue 1"
      },
      {
        "baseline": {
          "n": 3700,
          "rejected": 259
        },
        "current": {
          "n": 3700,
          "rejected": 666
        },
        "name": "Queue 2"
      }
    ],
    "claim": {
      "delta": 4.6,
      "mix": 0,
      "within": 4.6,
      "verdict": "RATE_SHIFT",
      "action": "REVIEW_RATES",
      "statuses": [
        "REVIEW",
        "MONITOR"
      ],
      "targets": [
        1
      ]
    },
    "production_action_authorized": false
  },
  {
    "schema": "riskrca.claim.v2",
    "threshold": 3,
    "rows": [
      {
        "baseline": {
          "n": 14800,
          "rejected": 2072
        },
        "current": {
          "n": 14800,
          "rejected": 2516
        },
        "name": "Queue 1"
      },
      {
        "baseline": {
          "n": 3700,
          "rejected": 259
        },
        "current": {
          "n": 3700,
          "rejected": 666
        },
        "name": "Queue 2"
      }
    ],
    "claim": {
      "delta": 4.6,
      "mix": 0,
      "within": 4.6,
      "verdict": "RATE_SHIFT",
      "action": "REVIEW_RATES",
      "statuses": [
        "REVIEW",
        "REVIEW"
      ],
      "targets": [
        1,
        2
      ]
    },
    "production_action_authorized": false
  }
];
