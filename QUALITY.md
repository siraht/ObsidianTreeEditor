# Quality policy

This repository uses **Agent Quality Gauntlet 2**. `quality/policy.toml` defines cumulative execution profiles and `quality/project.json` defines stack applicability, commands, paths, and thresholds. Exit 0 means checked and passed; exit 1 means the checker found a quality defect; exit 2 means policy or configuration is invalid; exit 3 means infrastructure failed or trustworthy evidence was not produced.

## Required workflow

1. Update `quality/change-risk.json` in observable product terms.
2. Read `KEYSTONE.md` and applicable `feature-spec/` documents.
3. Run `python3 quality/qg.py check fast` during implementation.
4. Run `python3 quality/qg.py check-risk --keep-going` and `python3 quality/qg.py review --write` before review.
5. A human reviews behavior contracts, QA procedures, expected-output changes, waivers, surviving mutations, and release controls according to the resolved risk profile.

Policy-plane files may change only during an explicit policy-maintenance task. A passing local hook is advisory; protected CI and code-owner review are authoritative.
