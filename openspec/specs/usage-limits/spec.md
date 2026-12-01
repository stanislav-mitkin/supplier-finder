# usage-limits Specification

## Purpose

Защищает бюджет владельца на публичном демо: ограничивает число платных операций с одного адреса и в сутки в целом, сохраняя при этом доступ к уже собранным результатам.

## Requirements

### Requirement: Per-client rate limit
The system SHALL limit paid operations per client IP address within a rolling hour: fresh searches (default 3) and RFQ drafts (default 10), configurable on the server. Replays of snapshots MUST NOT count against the limit. Client IP addresses MUST be stored only as salted hashes.

#### Scenario: Fourth search within an hour
- **WHEN** с одного IP за последний час уже выполнено 3 новых поиска и пользователь запускает четвёртый
- **THEN** новый поиск не запускается, и пользователь видит, через сколько минут лимит освободится

#### Scenario: Replay is not limited
- **WHEN** лимит новых поисков исчерпан, а пользователь нажимает чип-пример с seed-снимком
- **THEN** результаты показываются из снимка

#### Scenario: IP is not stored in clear
- **WHEN** администратор просматривает таблицу счётчиков
- **THEN** в ней нет IP-адресов в открытом виде, только хэши

### Requirement: Global daily budget
The system SHALL enforce a global daily budget of fresh searches (default 20) and RFQ drafts (default 200) across all clients, reset at midnight UTC and configurable on the server. When the budget is exhausted, the system MUST switch to cache-only mode for that operation until reset.

#### Scenario: Budget exhausted
- **WHEN** за сутки выполнено 20 новых поисков
- **THEN** новые поиски не запускаются ни для кого до полуночи UTC

### Requirement: Cache-only mode
In cache-only mode, or when a client exceeds its rate limit, a search request SHALL be served from the freshest available snapshot for the query (database, then seed) with a message explaining the limit. If no snapshot exists, the user MUST get a clear message with the time when searching becomes available, and a suggestion to try an example query.

#### Scenario: Limited but snapshot exists
- **WHEN** лимит исчерпан, а для запроса есть снимок трёхдневной давности
- **THEN** показывается снимок с пометкой о лимите и дате результата

#### Scenario: Limited and no snapshot
- **WHEN** лимит исчерпан и снимков для запроса нет
- **THEN** пользователь видит сообщение о лимите, время его сброса и предложение открыть один из примеров

#### Scenario: RFQ limit
- **WHEN** лимит черновиков КП исчерпан
- **THEN** диалог КП показывает сообщение о лимите, а введённые параметры сохраняются
