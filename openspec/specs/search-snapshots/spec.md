# search-snapshots Specification

## Purpose

Делает повторные и демонстрационные поиски мгновенными и бесплатными, а демо — устойчивым к сбоям: завершённые результаты сохраняются и воспроизводятся с честной пометкой даты.

## Requirements

### Requirement: Result snapshot
The system SHALL save a snapshot of every search run that ends with status `completed`: the query, shown supplier profiles, assessments, unavailable sources, usage report and completion time. Runs with status `partial` or `failed` MUST NOT produce snapshots.

#### Scenario: Completed run is saved
- **WHEN** поиск «моцарелла, Казань» завершился со статусом `completed`
- **THEN** сохраняется снимок с карточками, оценкой ИИ, списком пустых источников и временем завершения

#### Scenario: Partial run is not saved
- **WHEN** поиск завершился со статусом `partial`
- **THEN** снимок не сохраняется, и следующий такой же запрос выполняется заново

### Requirement: Snapshot replay
When a snapshot for the same normalized query exists and is younger than the configured TTL (24 hours by default), the system SHALL replay it instead of running the pipeline: the same events are streamed to the client without calling LLM or search providers. The user MUST see that the result is a saved one, with its date, and SHALL be able to request a fresh search.

#### Scenario: Repeat query is instant
- **WHEN** пользователь повторяет запрос «Моцарелла , казань» через час после успешного поиска «моцарелла, Казань»
- **THEN** результаты появляются сразу, без вызовов LLM и поиска, с пометкой «Сохранённый результат от <дата и время>»

#### Scenario: User forces a fresh search
- **WHEN** пользователь нажимает «Обновить» у сохранённого результата
- **THEN** запускается новый поиск, а при успешном завершении снимок заменяется новым

#### Scenario: Expired snapshot
- **WHEN** снимку больше TTL
- **THEN** запрос выполняется как новый поиск

### Requirement: Seed snapshots and warmed examples
The system SHALL ship seed snapshots for the demonstration example queries in the repository, produced by a warm-up script. Example chips in the UI SHALL use queries that have seed snapshots, so that clicking one shows results instantly. Seed snapshots MUST be marked with their collection date like any other snapshot.

#### Scenario: Example chip is instant
- **WHEN** пользователь нажимает чип-пример «крафт-упаковка для еды · Екатеринбург»
- **THEN** результаты появляются сразу из seed-снимка с датой сбора

#### Scenario: Warm-up refreshes seeds
- **WHEN** владелец запускает скрипт прогрева
- **THEN** для каждого примера выполняется новый поиск, и файлы seed-снимков перезаписываются только для успешно завершённых поисков

### Requirement: Fallback on provider failure
When a fresh search fails because a provider or configuration is unavailable, the system SHALL fall back to the most recent snapshot for the same query (database first, then seed) regardless of its age, clearly marked as a fallback. If no snapshot exists, the original error is shown.

#### Scenario: Provider down during the demo
- **WHEN** поисковый провайдер недоступен, а для запроса есть seed-снимок недельной давности
- **THEN** пользователь видит результаты снимка с пометкой «Поиск сейчас недоступен — показан сохранённый результат от <дата>»

#### Scenario: No snapshot to fall back to
- **WHEN** провайдер недоступен и снимков для запроса нет
- **THEN** пользователь видит исходное сообщение об ошибке и кнопку повтора
