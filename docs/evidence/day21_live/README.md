# Day 21 - the live public demo

**https://mekong-ricetwin.onrender.com** (Render free plan, region Oregon; service `srv-dc5t22cipgvc73b1k040`, deploys automatically from the branch
`wip/day10-g9-calibration-foundation`).

How it got there: the owner chose the live model and asked Claude to deploy without further steps. Render could not read the private repository, so the
owner chose to make the repository public (Claude first checked the whole history: no restricted NIS files, no keys or tokens, commit e-mails are GitHub
no-reply addresses; the old gate logs show the Windows user-folder name, accepted by the owner). The owner had also created a service in the dashboard
(the good address) without settings, so its first start failed by design ("public requires RICETWIN_ALLOWED_HOSTS"); Claude added the settings and the
health check through Render's API with the owner's token (read from a local file, never printed or committed), redeployed it, and deleted a duplicate
service Claude had created two minutes later in Singapore.

| File | Content |
|---|---|
| `smoke_live.txt` | 10/10 checks against the live site, and the X-Forwarded-For finding |
| `smoke_live_after_fix.txt` | the re-test after the CF-Connecting-IP fix |
| `live_farm.png`, `live_decision.png` | screenshots from the live run |
| `evidence_hashes.txt` | SHA-256 of every file in this folder |
