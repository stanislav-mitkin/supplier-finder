# quality-eval Specification

## Purpose

Даёт воспроизводимые цифры о полноте и достоверности собранных данных и о стоимости поиска, чтобы качество сервиса можно было обсуждать фактами, а не впечатлениями.

## Requirements

### Requirement: Golden query set
The repository SHALL contain a golden set of 10 search queries covering ingredients, finished goods and packaging across at least 6 different Russian regions, stored in a machine-readable file.

#### Scenario: Golden set coverage
- **WHEN** разработчик открывает файл golden set
- **THEN** в нём 10 запросов, среди них есть сырьё, готовая продукция и упаковка, а регионов не меньше 6

### Requirement: Evaluation report
An evaluation script SHALL run the full search pipeline for every golden query without using snapshots or the profile cache and produce a report with, per query and in total: number of shown cards, number of unavailable sources, share of cards with verified contacts, fill rate of each profile field, share of extracted values rejected by evidence verification, duration and token usage. The report SHALL be written to a Markdown file in the repository with the run date.

#### Scenario: Report is produced
- **WHEN** владелец запускает скрипт оценки
- **THEN** создаётся `docs/eval.md` с таблицей по запросам, итоговыми метриками и датой прогона

#### Scenario: Cache is bypassed
- **WHEN** скрипт оценки запускается повторно
- **THEN** все профили извлекаются заново, а не берутся из кэша

### Requirement: Contact re-verification
The evaluation SHALL independently re-fetch the source page of every verified phone and email and check that its digits or address are still present, reporting the share of contacts confirmed, not found and unreachable.

#### Scenario: Contact confirmed
- **WHEN** телефон извлечён со страницы контактов, и при повторной загрузке эти цифры на ней есть
- **THEN** контакт засчитывается как подтверждённый

#### Scenario: Unreachable source
- **WHEN** страница-источник при повторной проверке не открылась
- **THEN** контакт засчитывается как «не проверен», а не как ошибка извлечения

### Requirement: Offline evaluation
The evaluation script SHALL offer an offline mode that computes the same metrics over already collected results (seed snapshots and saved production run captures with their stored traces) without any LLM or search calls. The report MUST state which data it is based on and that it is not a full golden-set run; metrics that the data does not contain MUST be shown as unavailable rather than as zero.

#### Scenario: Free report from collected data
- **WHEN** владелец запускает оценку в офлайн-режиме
- **THEN** отчёт строится по seed-снимкам и сохранённым production-прогонам, без вызовов LLM и поиска, и в нём указан источник данных

#### Scenario: Missing metric is not zero
- **WHEN** у seed-снимка нет trace с отклонёнными значениями и длительности
- **THEN** в отчёте для него стоит «—», а итоговая доля отклонённых значений считается только по прогонам с trace

### Requirement: Relevance distribution
The evaluation report SHALL include the distribution of found suppliers by category relevance (high, medium, low, not assessed) taken from the AI assessment stored with each run, in total and per query. The report MUST state that relevance is graded by the AI assessment, not by a human.

#### Scenario: Relevance shown in the report
- **WHEN** отчёт строится по прогонам, где есть событие оценки ИИ
- **THEN** в отчёте указаны доли поставщиков с релевантностью high, medium и low и пометка, что это оценка ИИ

#### Scenario: Run without assessment
- **WHEN** у прогона нет оценки ИИ
- **THEN** его поставщики учитываются как «не оценено», а не как low

### Requirement: Human-labeled extraction precision
The evaluation tooling SHALL generate a reproducible random sample of extracted facts (field, value, quote, source URL) into a Markdown file for manual labeling, and SHALL compute extraction precision from the labeled file — overall and per field group — with the number of labeled facts. Unlabeled rows MUST be excluded from the precision and reported as unlabeled.

#### Scenario: Sample is reproducible
- **WHEN** выборка генерируется дважды с одним и тем же seed по одним и тем же данным
- **THEN** в неё попадают одни и те же факты в том же порядке

#### Scenario: Precision from labels
- **WHEN** в файле разметки 20 фактов, из них 18 отмечены «+», 1 — «−», 1 не размечен
- **THEN** отчёт показывает точность 18 из 19 (95%) и 1 неразмеченный факт
