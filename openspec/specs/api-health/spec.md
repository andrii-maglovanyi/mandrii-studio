# api-health Specification

## Purpose

Lets the host, a load balancer or a person check whether the API process is up and answering requests.

## Requirements

### Requirement: Health check
`GET /health` SHALL respond 200 with the JSON body `{"status":"ok"}` while the API is running. It SHALL need no authentication.

#### Scenario: API is running
- **WHEN** a client sends `GET /health`
- **THEN** the API responds 200 with content type `application/json` and body `{"status":"ok"}`

#### Scenario: Wrong method
- **WHEN** a client sends `POST /health`
- **THEN** the API responds 404 with a problem+json body
