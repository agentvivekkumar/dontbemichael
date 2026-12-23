'use strict';
/** The owner's privacy settings as the check reads them, for tests: a shop in
 *  Austin that looks after none of the protected groups, unless told otherwise. */
const loadTs = require('./load-ts.cjs');
const { privacyPolicy } = loadTs('src/shared/privacyRule.ts');
exports.policy = (privacy = { care: [] }, { shared = [], team = [], country = 'United States', name = 'Harbor & Pine', profile = {}, dataClasses } = {}) =>
  privacyPolicy({ businessName: name, industry: 'Retail Shop', privacy, dataClasses, companyProfile: { address: { country }, ...profile } }, shared, team);
