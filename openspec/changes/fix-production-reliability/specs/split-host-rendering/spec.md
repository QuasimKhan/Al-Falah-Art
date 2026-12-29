## Purpose
Keep direct storefront and account entry points functional when the API is hosted separately.

## ADDED Requirements
### Requirement: Deployable storefront
The Vercel artifact SHALL contain its runtime dependencies, serve server-rendered public links and isolate private shells from catalog failures.
#### Scenario: Fresh invocation
- **WHEN** an isolated deployment receives a home, catalog, product, robots or sitemap request
- **THEN** it serves HTML or the appropriate crawler document with the configured origin
#### Scenario: Render wakes up slowly
- **WHEN** a catalog call exceeds its budget
- **THEN** the renderer returns a recoverable response and private routes remain usable
