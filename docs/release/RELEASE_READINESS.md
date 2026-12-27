# Release readiness

> **Update 2026-12-27:** this describes an earlier state. On 2026-12-27 one real NPG Lite sent raw data over USB: six channels, 41,220 samples in 83 seconds, none lost or malformed. No electrodes were attached. Current state: [project status](../FINAL_PROJECT_STATUS.md). Recordings now stay in the browser, without encryption.

2026-12-25. See also the [final project status](../FINAL_PROJECT_STATUS.md).

| Use | Decision |
|---|---|
| Demonstration and development with the simulator | **Ready** |
| Bench test of an NPG Lite with nobody connected | **Ready to begin**, following the [test plan](../hardware/NPG_LITE_PHYSICAL_TEST_PLAN.md) |
| Use with a person and electrodes | **Not ready.** Bench tests must pass first |
| Everyday communication, or anything someone depends on | **Not ready** |
| Medical use | **Not intended** |

## Why the simulator version is ready

It installs from the lockfile without special options. Types, 111 unit tests, 67 browser tests and the build pass. The main tasks work by mouse, keyboard and simulated eye movements. Simulated data is always marked. Limits are documented.

## What stands in the way of more

| # | Issue | Needed |
|---|---|---|
| 1 | No contact with real hardware yet | Stage 1 of the test plan |
| 2 | Recognition known only from synthetic signals; about 76 % correct with strong drift or artifacts | Stage 2, then a proper study |
| 3 | False commands from natural blinks when the signal drifts | Real data and better separation |
| 4 | No licence for NeuroBridge | Owner's decision |
| 5 | No screen-reader or user testing | See [accessibility audit](../accessibility/ACCESSIBILITY_AUDIT.md) |
| 6 | Stored messages are not encrypted | Decide before use on shared computers |
| 7 | No version control | Create a repository |

## Publishing

HTTPS is required for Bluetooth and USB outside `localhost`. Set a Content Security Policy that allows only the site itself.
