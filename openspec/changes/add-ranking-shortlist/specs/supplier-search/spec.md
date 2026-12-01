## MODIFIED Requirements

### Requirement: Execution budgets
Each search run SHALL respect hard budgets: at most 12 candidate sites processed and at most 8 supplier cards shown, at most 2 pages fetched per site, a per-page fetch timeout of 5 seconds, and a total run duration within the deployment's function time limit. The first 8 prioritized candidates SHALL be processed first; reserve candidates (positions 9–12) MUST be processed only to replace candidates that produced an empty profile, and only while time budget remains. Exceeding a budget MUST skip the affected item, not fail the run.

#### Scenario: Slow site is skipped
- **WHEN** загрузка страницы кандидата не завершается за 5 секунд
- **THEN** страница пропускается, остальные кандидаты обрабатываются, а в трейсе отмечен таймаут

#### Scenario: Candidate cap
- **WHEN** после дедупликации осталось 20 кандидатов
- **THEN** система обрабатывает не более 12 из них и показывает не более 8 карточек, отдавая предпочтение сайтам поставщиков перед агрегаторами при равной позиции в выдаче

#### Scenario: Reserve candidate replaces an empty result
- **WHEN** 3 из первых 8 кандидатов дали пустой профиль, а время поиска ещё не исчерпано
- **THEN** система обрабатывает до 3 запасных кандидатов, и пользователь видит до 8 карточек с данными

#### Scenario: No reserves when results are good
- **WHEN** все первые 8 кандидатов дали непустые профили
- **THEN** запасные кандидаты не загружаются и не отправляются в LLM

## ADDED Requirements

### Requirement: Search cost report
The system SHALL report the resources used by each search run: LLM input and output tokens per model tier, the number of web search calls and fallback page-extraction calls, and the total duration. When per-unit prices are configured on the server, the system SHALL also show an estimated cost in rubles; otherwise it MUST show usage without a cost estimate. The report SHALL be stored with the search run and shown to the user after the run.

#### Scenario: Cost shown with configured prices
- **WHEN** на сервере заданы тарифы LLM, поиска и курс рубля, и поиск завершился
- **THEN** пользователь видит число токенов, число поисковых запросов и оценку стоимости поиска в рублях

#### Scenario: Usage without prices
- **WHEN** тарифы на сервере не заданы
- **THEN** пользователь видит токены и число запросов без суммы в рублях

#### Scenario: Cached suppliers are free
- **WHEN** все поставщики поиска взяты из кэша профилей
- **THEN** отчёт показывает 0 токенов на экстракцию
