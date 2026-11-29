# Day 21 (afternoon) - public deployment of the live model, prepared

Owner's request: "deploy it to publish; I want to share it and let other people test and use it." Decisions (asked): **live model on a server**; host
**Vercel** - changed to **Render** for the model because Vercel cannot run the long-lived Python process and cuts off long forwarded requests (explained to
the owner and in `docs/deployment/DEPLOY_PUBLIC.md`).

Built: public mode in the access policy (`backend/src/ricetwin/api/access.py`), cost limits (`limits.py`), the web app served by the API
(`RICETWIN_STATIC_DIR`), `Dockerfile`, `.dockerignore`, `render.yaml`, the guide `docs/deployment/DEPLOY_PUBLIC.md`. One existing test changed on purpose:
it had used "public" as its example of an invalid mode; it now uses an unknown mode, and new cases require the host list and forbid a token in public mode.

| File | Content |
|---|---|
| `smoke_local.txt` | the app run as the container runs it, used by a browser as a visitor: 10/10 checks |
| `mutation_check.txt` | 5 injected bugs in the new code, all caught |
| `public_farm.png`, `public_decision.png` | screenshots from that run |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |

**Not done by Claude:** creating the Render service (it needs the owner's Render account) and therefore the first Linux/Docker build and the live check.
