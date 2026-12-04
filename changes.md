
## Dynamic All-India State & District Cascading Dropdowns

- **Dataset (`public/data/india-states-districts.json`)**: Added complete All-India JSON mapping all 28 States and 8 Union Territories (36 entries) to their 790 alphabetically sorted districts.
- **Static Serving (`server.js`)**: Mounted `/public` and `/nitra/public` in the explicit static asset whitelist.
- **Frontend Cascading Dropdowns (`js/components.js`)**: Added `loadIndiaStatesDistricts()`, populated `#app_state` dynamically, updated `handleStateChange()` to clear and populate `#app_district` exclusively for the chosen state, added pre-selection for edit/resubmission (`existingApp`) and draft restore, and updated validation (`validateInternshipField`, `goToStep`) so District is validated for all States/UTs.
- **Cleanup (`js/db.js`, `models/seed.js`)**: Removed obsolete hardcoded Odisha-only `districts` and `states` default arrays.
