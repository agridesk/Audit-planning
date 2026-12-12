# AMS development instructions

## Binding project authority

Before analysis, implementation, review or deployment, read [AMS Master Roadmap V2.13 FINAL](docs/AMS_MASTER_ROADMAP_V2.13_FINAL_2026-12-12_FULL.txt). Approved by the project owner on 2026-12-12. It is the canonical roadmap for AMS 3.0 and supersedes previous roadmaps. Do not silently deviate; obtain explicit owner approval for conflicts or changes and record the decision in the repository. Continue independent non-conflicting work.

- Use the current 3.0 development baseline and existing domain services. No GAS or Google Sheets runtime, storage, writer or fallback. Firestore is the operational SSoT. All ordinary business functionality and configuration must be available from the role-aware Portal.
- P0: generic order import (ECAS 2027 first use case), strategic demand/capacity, rolling 12 months and calendar year, concept/scenarios, No Audit Left Behind and client capacity reporting/escalation.
- Horizontal P0 constraints: sector/client/geography independence; no hardcoded customer/scope/region business rules; intuitive, adaptive UI; no operational performance regression; privacy/security/legal readiness. WhatsApp integration uses the same canonical action services, with no second lifecycle engine.
- Preserve accepted 2.0 behavior and existing functional contracts unless explicitly superseded. Verify baseline, evidence, tests and release gates; do not claim deployment from a commit. No PROD writes or deploy without separate explicit authorization. Follow docs/AMS-GO-LIVE.md and docs/AMS-RELEASE-CHECKLIST.md.

This file is an entrypoint, not a substitute for reading the complete roadmap.
