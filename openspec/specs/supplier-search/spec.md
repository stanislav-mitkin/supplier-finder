# supplier-search Specification

## Purpose

Позволяет пользователю найти поставщиков food-товаров по категории товара и городу/региону: принимает запрос, ищет кандидатов в интернете в рамках жёстких бюджетов и выдаёт результаты потоком по мере готовности.

## Requirements

### Requirement: Search query input
The system SHALL accept a search query consisting of a required product category (free text, 2–100 characters) and a required city or region (free text, 2–100 characters). The system MUST reject invalid input with a field-level error message and MUST NOT start a search for it.

#### Scenario: Valid query starts a search
- **WHEN** пользователь вводит категорию «моцарелла» и регион «Казань» и отправляет форму
- **THEN** система запускает поиск и сразу показывает индикатор прогресса

#### Scenario: Missing region is rejected
- **WHEN** пользователь отправляет форму с категорией «крафт-упаковка» и пустым регионом
- **THEN** система показывает ошибку у поля «Регион» и не запускает поиск

### Requirement: Query expansion
The system SHALL expand the user query into 3 to 5 distinct web search phrasings in Russian that cover synonyms of the category and B2B intent (e.g. wholesale, manufacturer, supplier) and include the region. The phrasings used SHALL be visible in the search progress trace.

#### Scenario: Phrasings include region and B2B intent
- **WHEN** запрос «моцарелла, Казань» расширяется
- **THEN** каждая из 3–5 формулировок содержит регион, и хотя бы одна содержит маркер B2B-намерения («оптом», «производитель» или «поставщик»)

#### Scenario: Expansion failure falls back to the raw query
- **WHEN** LLM-вызов расширения запроса завершается ошибкой
- **THEN** система продолжает поиск с одной формулировкой «<категория> оптом <регион>» и отмечает это в трейсе

### Requirement: Candidate collection and deduplication
The system SHALL collect candidate pages from the configured web search provider for all phrasings, deduplicate them by registrable domain, and classify each candidate source as `supplier_site` or `aggregator` (B2B marketplaces and catalogs). Aggregator results MUST be kept and labelled, not discarded.

#### Scenario: Duplicate domains are merged
- **WHEN** две формулировки возвращают `https://example-cheese.ru/` и `https://example-cheese.ru/contacts`
- **THEN** в кандидатах остаётся один поставщик с доменом `example-cheese.ru`

#### Scenario: Aggregator is labelled
- **WHEN** среди результатов есть страница известного B2B-агрегатора
- **THEN** кандидат сохраняется с типом источника `aggregator`, и этот тип виден в карточке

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

### Requirement: Streaming results and progress
The system SHALL stream results to the user while the run is in progress: progress events per pipeline stage (expanding, searching, fetching, extracting, done) and each supplier card as soon as its profile is ready. The user MUST NOT wait for the whole run to see the first supplier.

#### Scenario: First card arrives before the run ends
- **WHEN** профиль первого кандидата извлечён, а остальные ещё обрабатываются
- **THEN** карточка первого поставщика уже отображается, а прогресс показывает текущий этап

#### Scenario: Interrupted run keeps partial results
- **WHEN** выполнение прерывается (таймаут функции или ошибка провайдера) после получения части карточек
- **THEN** полученные карточки остаются на экране, и пользователь видит сообщение о том, что результаты неполные

### Requirement: Search run record
The system SHALL persist every search run with its normalized query, status (`running`, `completed`, `partial`, `failed`), start and end time, the phrasings used, the processed candidate list and per-stage trace including errors and skipped items.

#### Scenario: Completed run is recorded
- **WHEN** поиск завершается без ошибок
- **THEN** в хранилище есть запись SearchRun со статусом `completed`, формулировками и списком обработанных доменов

#### Scenario: Provider outage is recorded
- **WHEN** провайдер поиска недоступен и ни одного кандидата не получено
- **THEN** SearchRun получает статус `failed` с текстом ошибки, а пользователь видит понятное сообщение и предложение повторить

### Requirement: Provider configuration
The system SHALL select the LLM provider/model and the web search provider from server-side environment configuration. API keys MUST stay server-side and MUST NOT be exposed to the browser. Missing required configuration MUST produce an explicit error at search time rather than silent empty results.

#### Scenario: Missing search key
- **WHEN** ключ выбранного поискового провайдера не задан в окружении
- **THEN** поиск завершается статусом `failed` с ошибкой конфигурации, а не пустым списком поставщиков

#### Scenario: Keys are not leaked
- **WHEN** пользователь открывает страницу и инспектирует клиентский бандл и сетевые ответы
- **THEN** в них нет API-ключей провайдеров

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
