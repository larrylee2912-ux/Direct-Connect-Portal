<!--
LEEWAY HEADER — DO NOT REMOVE

REGION: LEEWAY.PORTAL.DOCUMENTATION
TAG: LEEWAY.PORTAL.INTEGRATION

5WH:
WHAT = External integration and canonical LeeWay ecosystem binding specification for LeeWay Portal.
WHY = Record inspected canonical sources, inaccessible repositories, and optional external adapter contracts truthfully.
WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
WHERE = INTEGRATION.md
WHEN = 2026-11-27
HOW = Documents GitHub source inspection results and environment bindings for OAuth, Device MCP, Formula Fabric, and Receipt Authority.

LICENSE = MIT
-->

# Integration & Canonical Governance Bindings

## Canonical Source Inspection Status

| Repository | Inspection Status | Notes |
| :--- | :--- | :--- |
| `4citeB4U/LeeWay-Standards` | `AVAILABLE / READ` | Reviewed `AGENTS.md`, `PERMANENT-ENGINEERING-RULES.md` (R01–R25), `LEEWAY-CANONICAL-ENGINEERING-LAWS.md`, `CANONICAL_RUNTIME_STACK.md`, `leeway-header.schema.json`, `leeway-application-manifest.v1.schema.json`, and `public/LeeWayStandardslogo.png`. |
| `4citeB4U/LeeWay-Agent-Skills` | `AVAILABLE / READ` | Reviewed `MEMORY.md`, `leeway-device-bridge/SKILL.md`, `leeway-communications-action-fabric/SKILL.md`, and `leeway-formula-fabric/SKILL.md`. |
| `4citeB4U/LEEWAY-DEVICE-BRIDGE` | `AVAILABLE / READ` | Reviewed `README.md` architectural and deployment contracts. |
| `4citeB4U/LeeWay-Engineering` | `SOURCE_NOT_READ (HTTP 404)` | Inaccessible via public GitHub API during this session. |
| `4citeB4U/Receipt-Authority` | `SOURCE_NOT_READ (HTTP 404)` | Inaccessible via public GitHub raw endpoint during this session. |

## External Adapter Bindings

- **Gmail REST API**: Requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` with callback `<APP_URL>/auth/oauth/callback`. Fallback: App-Password IMAP/SMTP (`imap.gmail.com:993`, `smtp.gmail.com:465`).
- **Outlook Graph API**: Requires `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET` with callback `<APP_URL>/auth/oauth/callback`. Fallback: Office365 IMAP/SMTP.
- **Proton Mail Bridge**: Requires local or host Proton Mail Bridge (`127.0.0.1:1143` IMAP, `127.0.0.1:1025` SMTP).
- **Device Bridge session**: This standalone portal registers its own device passport and does not inherit the Device Bridge MCP connector's OAuth session. The public Device Bridge dashboard documents that it does not inherit a ChatGPT connector bearer token. Integrating a shared session requires an explicit approved host/session contract; none is implemented here.
- **Call audio**: The portal currently sends dial work orders over its own WebSocket and launches the paired phone's OS `tel:` intent. It does not invoke a Leeway telephony capability or transfer call audio. The configured gateway variable is not an execution adapter.
- **LeeWay Formula Fabric & Receipt Authority**: Optional `LEEWAY_FORMULA_FABRIC_URL` and `LEEWAY_RECEIPT_AUTHORITY_URL`; standalone mode generates local SHA-256 digests and `LOCAL_UNVERIFIED_RECEIPT` records without fabricating Veritas approval.
