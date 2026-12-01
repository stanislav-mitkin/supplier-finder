## MODIFIED Requirements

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
