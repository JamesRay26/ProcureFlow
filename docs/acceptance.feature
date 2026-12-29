Feature: Procurement authorization and receipt
  # FR-101, FR-102, TC-RBAC-01..04
  Scenario Outline: Approval requires the procurement manager role
    Given an authenticated <role> in the request workspace
    And a pending procurement request
    When approval is attempted through the actual server action
    Then the outcome is <outcome>
    Examples:
      | role                | outcome |
      | WAREHOUSE_STAFF      | denied  |
      | AUDITOR             | denied  |
      | ADMIN               | denied  |
      | PROCUREMENT_MANAGER | approved |

  # FR-103, FR-104, TC-RW-05
  Scenario: Return and correct a request
    Given a manager returns a pending request with correction notes
    When its original requester corrects and resubmits it
    Then its status is PENDING
    And the correction and resubmission are audited

  # FR-105, TC-SCAN
  Scenario: Receive an approved shipment once
    Given an approved shipment at checkpoint 3
    And warehouse capacity supports the incoming quantity
    When warehouse staff scan checkpoint 4
    Then physical stock increases by the shipment quantity once
    And shipment status becomes DELIVERED
    And replaying the scan is rejected

Feature: Safe outbound allocation
  # FR-106, TC-TXN-01
  Scenario: Concurrent allocations cannot overspend stock
    Given 100 available units
    When a manager concurrently allocates 80 and 50 units with distinct operation keys
    Then only one allocation succeeds
    And stock is never negative

  # FR-106, TC-TXN-02
  Scenario: Valid concurrent allocations preserve stock
    Given 100 available units
    When a manager concurrently allocates 40 and 30 units
    Then both allocations succeed
    And available stock is 30

  # FR-106, TC-TXN-03, TC-ERR-02
  Scenario: Retrying an allocation cannot deduct twice
    Given a 20-unit allocation has already succeeded from 100 units
    When the exact same operation key and payload are retried
    Then the original allocation identifier is returned
    And available stock remains 80

  Scenario: Audit failure rolls back allocation
    Given 100 available units
    When audit persistence fails during a 30-unit allocation
    Then available stock remains 100
    And no allocation record is committed

Feature: Separation of duties
  # FR-104, TC-RBAC-05
  Scenario: A manager cannot approve their own request
    Given a procurement manager created a pending request
    When the same manager attempts to approve it
    Then the approval is denied
    And the request remains PENDING for another procurement manager
