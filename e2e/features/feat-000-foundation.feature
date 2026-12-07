Feature: FEAT-000 Foundation

  @FEAT-000 @FAC-001
  Scenario: The preview serves Office Parking and its seeded office directory
    Given the isolated demo has a migrated directory seeded with the three sample offices
    When the browser and API services start for preview
    Then the Office Parking sign-in screen loads in the browser
    And the public health API responds with 200 and reports that the service is OK without sign-in
    When the demo employee signs in and requests the office directory
    Then the directory API responds with 200 and returns exactly these offices and time zones
      | Office                  | Time zone           |
      | Boston · Seaport Office | America/New_York    |
      | Denver · Union Office   | America/Denver      |
      | Seattle · Harbor Office | America/Los_Angeles |
    And the Office chooser offers the same three offices
    When the employee selects Denver · Union Office
    Then the footer names Denver · Union Office and shows its time zone

  @FEAT-000 @FAC-002
  Scenario: The demo employee can use only the employee workspace
    Given a fresh signed-out browser in the isolated demo
    When the demo employee signs in
    Then the session API verifies the employee identity and grants employee access but not Facilities access
    And the navigation offers Reserve, Bookings, and History but not Inventory or Closures
    When the employee opens the Inventory view directly
    Then the browser shows Reserve a space instead of the Facilities workspace

  @FEAT-000 @FAC-002
  Scenario: The demo Facilities account can use both workspaces
    Given a separate fresh signed-out browser in the isolated demo
    When the demo Facilities user signs in
    Then the session API verifies the Facilities user's distinct identity and grants both employee and Facilities access
    And the navigation offers Reserve, Bookings, History, Inventory, and Closures
    When the Facilities user opens Inventory
    Then Parking inventory is shown in the Facilities workspace
    When the Facilities user opens Bookings
    Then My bookings is shown in the employee workspace

  @FEAT-000 @FAC-002
  Scenario: A signed-out visitor cannot access the workspace or its APIs
    Given a fresh signed-out browser in the isolated demo
    When the visitor opens the Reserve view directly
    Then Office Parking shows Sign in without workspace navigation
    When the visitor directly requests the session and office directory APIs
    Then both APIs respond with 401 and reveal no session or office data

  @FEAT-000 @FAC-002
  Scenario: Signing out invalidates the session on the server
    Given the demo employee is signed in in a fresh isolated demo session
    And the session and office directory APIs accept that session
    When the employee chooses Sign out
    Then the sign-out API responds with 204 and the browser returns to Sign in
    And reloading does not restore the workspace
    When the session and office directory APIs are each called without a session and again with the prior session
    Then every request responds with 401 and reveals no session or office data

  @FEAT-000 @FAC-002
  Scenario: An active session loses access when the employee becomes ineligible
    Given the demo Facilities user is signed in in a separate eligibility test deployment
    And the session and office directory APIs accept that session
    When the test identity authority marks that Facilities user ineligible without signing them out
    And the user directly requests the session and office directory APIs with the same session
    Then both APIs respond with 403 and reveal no session or office data

  @FEAT-000 @FAC-002
  Scenario: Production offers neither demo sign-in nor demo seeding
    Given the production build and API are running with demo settings absent
    And the demo employee has a valid session in a separate isolated demo
    When a signed-out visitor opens the production sign-in screen
    Then the demo sign-in form is not offered
    When the demo employee attempts demo sign-in against the production API
    Then the API responds with 404 and creates no session
    When the employee presents the isolated demo session to the production session and office directory APIs
    Then both APIs respond with 401 and reveal no session or office data
    When the demo seed command is run with the production configuration
    Then it exits unsuccessfully before writing any demo data

  @FEAT-000 @FAC-002
  Scenario: A production deployment fails closed if demo mode is requested
    Given a production-classified deployment configured to request demo mode with isolated demo inputs
    When the API and demo seed command are started independently with that configuration
    Then the API refuses to start and serves no requests
    And the seed command exits unsuccessfully before writing any demo data

  @FEAT-000 @FAC-003
  Scenario Outline: The shell is usable with a keyboard at narrow and wide sizes
    Given a fresh browser at the <viewport> viewport with a light color preference
    And the demo employee is signed in and viewing Reserve a space
    When the employee uses the keyboard to focus Skip to content
    Then the skip link is visible and has a visible focus indicator
    And only Reserve is marked as the current page in Parking workspace navigation
    When the employee activates Skip to content with Enter
    Then focus moves to the main content
    When the employee moves keyboard focus to Bookings
    Then Bookings has a visible focus indicator
    When the employee opens Bookings with Enter
    Then focus moves to the My bookings heading
    And only Bookings is marked as the current page in Parking workspace navigation
    When the employee focuses and activates the Dark theme button with the keyboard
    Then the button is visibly focused, reports that it is pressed, and the shell uses the dark theme
    And the Office Parking header, navigation, main content, and footer fit without horizontal page scrolling
    When the employee activates the Dark theme button again with the keyboard
    Then the button reports that it is not pressed and the shell returns to the light theme

    Examples:
      | viewport               |
      | narrow (320 by 800)    |
      | wide (1280 by 900)     |
