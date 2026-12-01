## ADDED Requirements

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
