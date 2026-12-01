# supplier-shortlist Specification

## Purpose

Превращает результаты поиска в рабочий список закупщика: поставщики, отобранные с заметками, сохраняются между поисками, и для каждого можно получить готовый черновик запроса коммерческого предложения.

## Requirements

### Requirement: Shortlist
The system SHALL let the user add any shown supplier to a shortlist and remove it, regardless of the size of the supplier profile. The shortlist SHALL store a snapshot of the supplier profile, the query it was found by and the time it was added, and SHALL persist in the user's browser across page reloads and new searches. The shortlist MUST be viewable as a separate list independent of the current search results. Oversized profile data MUST be trimmed to storage limits instead of being rejected, and a failed shortlist operation MUST be reported to the user.

#### Scenario: Supplier survives a new search
- **WHEN** пользователь добавил поставщика в шортлист, затем выполнил другой поиск и перезагрузил страницу
- **THEN** поставщик по-прежнему есть в шортлисте с данными на момент добавления и исходным запросом

#### Scenario: Shortlisted state is visible in results
- **WHEN** поставщик из текущей выдачи уже есть в шортлисте
- **THEN** его карточка и строка таблицы отмечены как добавленные, а действие меняется на «Убрать из шортлиста»

#### Scenario: Large profile is added
- **WHEN** пользователь добавляет поставщика, у которого в ассортименте 31 позиция
- **THEN** поставщик появляется в шортлисте, а список ассортимента сохранён в пределах лимита хранения

#### Scenario: Storage failure is reported
- **WHEN** браузер не даёт записать шортлист (хранилище переполнено или отключено)
- **THEN** пользователь видит уведомление об ошибке, а кнопка не показывает поставщика как добавленного

#### Scenario: Removal can be undone
- **WHEN** пользователь убирает поставщика из шортлиста
- **THEN** появляется уведомление «Убрано из шортлиста» с действием «Вернуть», которое восстанавливает запись вместе с заметкой

### Requirement: Supplier notes
The system SHALL let the user write a free-text note (up to 2000 characters) for each shortlisted supplier and mark whether the supplier has been contacted. Notes and the contacted mark MUST be saved automatically and persist together with the shortlist entry.

#### Scenario: Note is kept
- **WHEN** пользователь пишет заметку «Звонил, ждут реквизиты» и перезагружает страницу
- **THEN** заметка отображается у этого поставщика в шортлисте

#### Scenario: Contacted mark
- **WHEN** пользователь отмечает поставщика как «Связался»
- **THEN** отметка сохраняется и видна в шортлисте

### Requirement: RFQ draft
The system SHALL generate a draft request for a commercial proposal (запрос КП) to a selected supplier from the user's request parameters and the supplier's verified profile. The draft MUST ask for every important term missing from the profile and MUST NOT state unverified facts. The system MUST NOT send the message itself; it SHALL offer copying and, when a verified email exists, opening the draft in the user's mail client.

#### Scenario: Draft asks for missing data
- **WHEN** у поставщика не указаны цена и сертификаты, и пользователь запрашивает черновик на 500 кг в Казань
- **THEN** черновик содержит объём 500 кг, город Казань и просьбу сообщить цену и предоставить сертификаты

#### Scenario: Mail client opens with the draft
- **WHEN** у поставщика есть проверенный email и пользователь нажимает «Открыть в почте»
- **THEN** открывается почтовый клиент с адресом поставщика, темой и текстом черновика

#### Scenario: No email available
- **WHEN** у поставщика нет проверенного email
- **THEN** доступно только копирование черновика, а рядом показаны телефоны поставщика

#### Scenario: Generation failure
- **WHEN** вызов генерации черновика завершился ошибкой
- **THEN** пользователь видит сообщение об ошибке и может повторить попытку, введённые параметры не теряются
