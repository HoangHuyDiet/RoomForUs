# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

STRIDE backend — Spring Boot 3.3.x REST API (Java 21, Maven). PostgreSQL for prod/dev/CI/tests (profile `ci`). JWT auth (jjwt). Liquibase manages the schema (`ddl-auto: validate` — never rely on Hibernate to create/alter tables).

## Commands

```bash
# Run against Postgres — requires env vars:
#   DB_URL, DB_USERNAME, DB_PASSWORD, JWT_SECRET (>= 32 bytes)
mvn spring-boot:run

# Full CI locally (Docker Postgres 16 + mvn verify, profile ci)
./scripts/ci-local.sh

# Build / test (SpringBootTest needs Postgres — same as CI)
mvn clean package
mvn test
mvn test -Dtest=SomeTestClass          # single test class
mvn test -Dtest=SomeTestClass#method   # single test method
```

Requires **JDK 21**. Swagger UI at `http://localhost:8080/swagger-ui.html`.

## Architecture

Flat layered packages under `com.olhub.stride`, flow: **controller → facade → service → repository**.

- `controller/` — thin REST endpoints, base path `/api/v1`. No business logic; delegate to a facade (or service for simple cases). Return `ResponseGeneral<T>` (paginated lists: `PageResponse<T>`).
- `facade/` (+ `impl/`) — orchestration across services (e.g. `ProjectFacadeImpl` checks workspace membership via `WorkspaceService` before delegating to `ProjectService`). Cross-service coordination and authorization checks live here, not in services.
- `service/` (+ `impl/`) — business logic. Always interface in `service/<domain>/`, implementation in `service/<domain>/impl/`. Constructor injection via `@RequiredArgsConstructor`.
- `repository/` — Spring Data JPA interfaces.
- `entity/` — extends `AuditEntity` (which extends `BaseEntity`): UUIDv7 PK generated app-side in `@PrePersist`, `createdAt/updatedAt` as `Instant`, `createdBy/updatedBy` as UUID via Spring Data auditing (`SecurityAuditorAware`). **No JPA relationships** — FKs are plain `UUID` columns; join manually in queries.
- `exception/` — hierarchy: `BaseException` (carries `ErrorCode` + i18n params) → `BusinessException` / auth exceptions → concrete exceptions in `exception/business/` and `exception/auth/`. `ErrorCode` enum (in `dto/enums/`) bundles the app error code string, i18n message key, and `HttpStatus`. `GlobalExceptionHandler` (`advice/`) maps `BaseException` to `ResponseGeneral.error` with the status from `ErrorCode` — so throwing the right exception with the right `ErrorCode` is all a service needs to do.
- `filter/` + `security/` — `JwtAuthenticationFilter` puts the user's **UUID directly as the principal** in the `SecurityContext`. Retrieve it with `SecurityUtils.getCurrentUserId()` (`utils/`).

## Conventions

- **DB changes**: every schema change is a new Liquibase changeset XML in `src/main/resources/db/changelog/changes/` included from `master.xml` (filename pattern `YYYYMMDD-HHmm-name.xml`). Entity annotations must match the migrated schema exactly or startup validation fails.
- **i18n**: every client-facing message goes through `MessageService` with keys from `MessageKeyConstant` defined in `resources/i18n/messages*.properties` (Vietnamese default, `Accept-Language` switches). Validation messages reference keys as `"{" + MessageKeyConstant.X + "}"`.
- **Time**: store and process as `Instant` (UTC).
- **Logging**: method entry logs in the form `log.info("(methodName) param: {}", param)` — the method name in parentheses is the established pattern across controller/facade/service layers.
- **DTOs**: request DTOs in `dto/request/` validated with `@Valid`; response DTOs in `dto/response/`. Entities never leave the service layer.
- Soft delete where used (e.g. `Project`): `@SQLDelete` + `@SQLRestriction` on `deleted_at`.

## Language note

README, i18n defaults, and team communication are in Vietnamese; respond to the team in Vietnamese when they write in Vietnamese.
