# Spec Delta

## Purpose

Makes local setup and production release repeatable, with health visibility, protected secrets, HTTPS routing, and operator instructions suitable for a first EC2 deployment.

## ADDED Requirements

### Requirement: The application can run in a reproducible container environment
The system SHALL provide a documented container-based setup for the frontend and API that can be configured without embedding deployment secrets in images.

#### Scenario: Developer starts the local environment
- **WHEN** a developer supplies the documented local configuration and starts the container environment
- **THEN** the frontend and API become available and the API reports health

### Requirement: Application release metadata is consistent
The client and server packages SHALL use semantic version `1.0.0`, and the API health response and public UI metadata SHALL report the deployed release version.

#### Scenario: Operator checks the deployed release
- **WHEN** an operator reads the API health response or public UI metadata
- **THEN** both identify the same semantic application release as the package metadata

### Requirement: Production traffic uses the configured reverse proxy
The production deployment SHALL route `/` to the frontend and `/api` to the API over HTTPS and SHALL permit design file uploads up to 20 MB.

#### Scenario: Customer uploads an allowed design file
- **WHEN** an authenticated user uploads a file within the documented size limit through HTTPS
- **THEN** the reverse proxy forwards the request to the API without truncating the file

### Requirement: Main-branch deployment runs required checks before release
The deployment workflow SHALL run configured validation, build production images, and deploy to the configured EC2 host only after prior steps succeed.

#### Scenario: Main-branch release succeeds
- **WHEN** a change is pushed to the configured production branch and validation and image build succeed
- **THEN** the workflow deploys the new version to the configured EC2 environment

#### Scenario: Validation or image build fails
- **WHEN** a required workflow step fails
- **THEN** the workflow does not deploy that release

### Requirement: Operators can configure and deploy the application from documentation
The project SHALL document architecture, folder structure, environment variable names, local setup, EC2 provisioning, security groups, domain and HTTPS configuration, Google OAuth, Razorpay, and deployment workflow setup.

#### Scenario: Operator prepares a new environment
- **WHEN** an operator follows the deployment guide with the required provider credentials
- **THEN** the guide provides the information needed to configure and launch the application without relying on undocumented local state
