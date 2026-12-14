---
name: mw-nfse
description: Maintain and validate the Brazilian national NFS-e integration, DPS signing, certificate validation, official API, and fiscal document storage.
---

# MW NFS-e

Inspect existing fiscal code and tests before modifying anything. Preserve existing UI, numbering, and storage integrations.

## References
- Official documentation: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/
- Candidate library: https://github.com/Gomes343/PyNFSeNacional
- Alternative reference: https://github.com/mupisystems/nfse_nacional

Audit licenses, source, dependencies, supported schemas and current official API contracts before adopting any external library. Pin reviewed versions. Never execute unreviewed installation scripts.

## Validation workflow
1. Identify existing fiscal service, runtime, configuration, and tests. Prefer repairing existing implementation over replacing it.
2. Validate A1 certificate chain, expiry, identity and revocation. Diagnose unavailable CRL/OCSP endpoints, DNS, proxy, network and trust store. Never bypass revocation or TLS validation.
3. Validate DPS against the official environment-specific XSD and verify XMLDSIG locally. Verify mTLS independently.
4. Confirm municipal and taxpayer configuration, applicable tax rules and schema version with authoritative sources.
5. Keep homologation and production separate and fail closed. Do not transmit, cancel or mutate fiscal records without explicit authorization for that operation in the current turn.
6. Use stable DPS identifiers and reconcile uncertain responses by querying before retrying. Do not advance numbering on unconfirmed transmission.
7. Store official authorized XML and DANFSe in existing private storage, with audit trails and access controls. Do not expose credentials, PFX files, passwords, private customer records or raw sensitive logs in this public repository.
8. Run local tests with synthetic fixtures; distinguish mocked tests from real government responses. Report actual errors and blockers; never claim authorization without official confirmation.
9. Keep production issuance disabled until the operator explicitly authorizes activation after successful validation.

This skill is procedural guidance, not an installed fiscal SDK or proof of successful issuance.
