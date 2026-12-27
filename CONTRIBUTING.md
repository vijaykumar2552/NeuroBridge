# Contributing

NeuroBridge is a research prototype. Correctness and safety come before new features.

> No licence has been chosen yet. Until there is one, please open an issue before you send code.

## Never include

- Recordings, connection reports or messages of a real person, also not in an issue. Use the simulator to show a problem.
- Passwords, keys or `.env` files.
- Code whose licence is missing or unclear. Read the [reuse decisions](docs/open_source/REUSE_DECISIONS.md) first.
- Electrode positions, signal limits or accuracy figures without a source.

## Report a problem

Name your browser, its version, the steps, what you expected and what happened. Say whether the signal was simulated or came from a board.

**Security or safety problem:** do not describe it in a public issue. Use "Report a vulnerability" under the repository's Security tab if it is there. Otherwise open an issue that only asks for a private contact.

## Change the code

1. Read the [architecture](docs/40_HOUR/ARCHITECTURE.md) and the rules in the [developer guide](docs/DEVELOPER_GUIDE.md).
2. Keep the change small and add a test that fails without it.
3. Run all of these:

   ```powershell
   npm run lint
   npm test
   npm run build
   npm run e2e
   ```

4. For changes to filters, recognition or calibration, run `npm run bench` too and give the numbers before and after. Do not tune on its seeds.
5. Describe what you tested, and with which kind of signal: simulated, artificial device, or real board without electrodes.

Do not weaken a test to make it pass. Do not run tests with electrodes on a person for this project; they are [blocked](docs/hardware/FINAL_REAL_EOG_VALIDATION_PLAN.md).
