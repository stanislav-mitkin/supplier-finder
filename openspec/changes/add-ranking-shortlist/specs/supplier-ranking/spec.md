## Purpose

Помогает решить, с кем из найденных поставщиков связаться первым: прозрачный балл с видимыми составляющими, объяснение и риски по каждому поставщику, сравнительная таблица, сортировка и фильтры.

## ADDED Requirements

### Requirement: Supplier score
The system SHALL compute a score from 0 to 100 for every shown supplier as a sum of visible components: contactability (verified phone or email), region fit (supplier located in the query region, or delivering to it), data completeness (MOQ, price, documents, delivery terms), supplier type and source type (manufacturer and company site above distributor and aggregator), and category relevance. All components except category relevance MUST be computed deterministically from verified profile facts. The user SHALL be able to see how the score is composed.

#### Scenario: Contactable local manufacturer ranks high
- **WHEN** у поставщика A есть проверенный телефон, он находится в регионе запроса, указаны MOQ и сертификаты, тип — производитель, а у поставщика B нет контактов и он агрегатор
- **THEN** балл A выше балла B

#### Scenario: Delivery to the region counts as region fit
- **WHEN** поставщик находится в другом городе, но среди регионов доставки есть регион запроса
- **THEN** составляющая «регион» больше нуля, но меньше, чем у поставщика, находящегося в регионе запроса

#### Scenario: Score breakdown is visible
- **WHEN** пользователь открывает разбор балла поставщика
- **THEN** он видит каждую составляющую с её вкладом в баллах

#### Scenario: Score is available before relevance arrives
- **WHEN** карточка поставщика пришла, а оценка релевантности ещё не готова
- **THEN** карточка показывает предварительный балл без составляющей релевантности, а после её получения балл обновляется

### Requirement: Supplier assessment
After all suppliers of a run are extracted, the system SHALL produce, in a single LLM call for the whole run, for each supplier: a category relevance grade (high, medium, low) and a short assessment with reasons to contact and risks or questions to clarify. The assessment MUST rely only on verified profile facts and MUST NOT state facts absent from the profile. If the call fails, the run MUST still complete with deterministic scores and no assessment.

#### Scenario: Assessment names missing data as a risk
- **WHEN** у поставщика не указаны цена и документы
- **THEN** в рисках указано, что цену и документы нужно уточнить, а не приведены выдуманные значения

#### Scenario: Assessment failure does not break the run
- **WHEN** batch-вызов оценки завершился ошибкой
- **THEN** поиск завершается со статусом `completed`, карточки показывают детерминированный балл, а пользователь видит пометку, что оценка недоступна

#### Scenario: Irrelevant supplier is demoted
- **WHEN** по запросу «моцарелла» найден поставщик только хлебобулочных изделий
- **THEN** его релевантность — low, и он оказывается ниже релевантных поставщиков при сортировке по баллу

### Requirement: Comparison view
The system SHALL offer a table view of the shown suppliers with one row per supplier and columns for score, name and website, supplier type, location, delivery to the query region, contacts availability, MOQ, price and documents. The user SHALL be able to switch between card view and table view without repeating the search. Results SHALL be ordered by score once the run is finished; while the run is in progress, cards keep their arrival order.

#### Scenario: Switching to the table
- **WHEN** поиск завершён и пользователь выбирает вид «Таблица»
- **THEN** все показанные поставщики отображаются строками таблицы, отсортированными по убыванию балла

#### Scenario: No reordering while streaming
- **WHEN** поиск ещё идёт и приходит новая карточка с более высоким баллом
- **THEN** уже показанные карточки не меняют позицию до завершения поиска

### Requirement: Result filters
The system SHALL let the user filter shown suppliers by: has verified contacts, located in the query region, delivers to the query region, has documents or certificates, has price or MOQ, company sites only (excludes aggregators). Filters MUST apply instantly on the client without a new search and SHALL show how many suppliers match.

#### Scenario: Filter by contacts
- **WHEN** пользователь включает фильтр «Есть контакты»
- **THEN** остаются только поставщики с проверенным телефоном или email, и счётчик показывает их число

#### Scenario: Filters leave nothing
- **WHEN** выбранные фильтры не оставляют ни одного поставщика
- **THEN** система показывает сообщение «Нет поставщиков под фильтры» и кнопку сброса фильтров
