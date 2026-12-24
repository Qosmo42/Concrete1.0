import type { Place } from '../types';

/**
 * Complete dataset of 247 places:
 * - 193 UN member states
 * - 4 non-UN / observer / partially recognized countries (Vatican City, Palestine, Kosovo, Taiwan)
 * - 50 inhabited territories
 *
 * Populations and areas (km²) reflect approximate modern estimates (2024–2026) suitable for learning & ordering.
 */
export const PLACES: Place[] = [
  // =========================================================================
  // AFRICA — 54 UN Member States
  // =========================================================================
  { id: 'DZ', name: 'Algeria', isoNumeric: '012', category: 'un-member', population: 46800000, areaKm2: 2381741, coords: [1.66, 28.03], continent: 'Africa' },
  { id: 'AO', name: 'Angola', isoNumeric: '024', category: 'un-member', population: 37885000, areaKm2: 1246700, coords: [17.87, -11.2], continent: 'Africa' },
  { id: 'BJ', name: 'Benin', isoNumeric: '204', category: 'un-member', population: 14462000, areaKm2: 112622, coords: [2.32, 9.31], continent: 'Africa' },
  { id: 'BW', name: 'Botswana', isoNumeric: '072', category: 'un-member', population: 2521000, areaKm2: 581730, coords: [24.68, -22.33], continent: 'Africa' },
  { id: 'BF', name: 'Burkina Faso', isoNumeric: '854', category: 'un-member', population: 23548000, areaKm2: 274200, coords: [-1.56, 12.24], continent: 'Africa' },
  { id: 'BI', name: 'Burundi', isoNumeric: '108', category: 'un-member', population: 14047000, areaKm2: 27834, coords: [29.92, -3.37], continent: 'Africa' },
  { id: 'CV', name: 'Cabo Verde', isoNumeric: '132', category: 'un-member', population: 525000, areaKm2: 4033, coords: [-23.61, 15.12], continent: 'Africa', isMicrostate: true, focusScale: 18 },
  { id: 'CM', name: 'Cameroon', isoNumeric: '120', category: 'un-member', population: 29123000, areaKm2: 475442, coords: [12.35, 7.37], continent: 'Africa' },
  { id: 'CF', name: 'Central African Republic', isoNumeric: '140', category: 'un-member', population: 5330000, areaKm2: 622984, coords: [20.94, 6.61], continent: 'Africa' },
  { id: 'TD', name: 'Chad', isoNumeric: '148', category: 'un-member', population: 20299000, areaKm2: 1284000, coords: [18.73, 15.45], continent: 'Africa' },
  { id: 'KM', name: 'Comoros', isoNumeric: '174', category: 'un-member', population: 866000, areaKm2: 1861, coords: [43.87, -11.88], continent: 'Africa', isMicrostate: true, focusScale: 24 },
  { id: 'CG', name: 'Republic of the Congo', isoNumeric: '178', category: 'un-member', population: 6332000, areaKm2: 342000, coords: [15.83, -0.23], continent: 'Africa' },
  { id: 'CD', name: 'Democratic Republic of the Congo', isoNumeric: '180', category: 'un-member', population: 109276000, areaKm2: 2344858, coords: [21.76, -4.04], continent: 'Africa' },
  { id: 'CI', name: "Côte d'Ivoire", isoNumeric: '384', category: 'un-member', population: 31934000, areaKm2: 322463, coords: [-5.55, 7.54], continent: 'Africa' },
  { id: 'DJ', name: 'Djibouti', isoNumeric: '262', category: 'un-member', population: 1168000, areaKm2: 23200, coords: [42.59, 11.83], continent: 'Africa', isMicrostate: true, focusScale: 14 },
  { id: 'EG', name: 'Egypt', isoNumeric: '818', category: 'un-member', population: 116538000, areaKm2: 1002450, coords: [30.8, 26.82], continent: 'Africa' },
  { id: 'GQ', name: 'Equatorial Guinea', isoNumeric: '226', category: 'un-member', population: 1892000, areaKm2: 28051, coords: [10.27, 1.65], continent: 'Africa' },
  { id: 'ER', name: 'Eritrea', isoNumeric: '232', category: 'un-member', population: 3535000, areaKm2: 117600, coords: [39.78, 15.18], continent: 'Africa' },
  { id: 'SZ', name: 'Eswatini', isoNumeric: '748', category: 'un-member', population: 1242000, areaKm2: 17364, coords: [31.47, -26.52], continent: 'Africa', isMicrostate: true, focusScale: 14 },
  { id: 'ET', name: 'Ethiopia', isoNumeric: '231', category: 'un-member', population: 132059000, areaKm2: 1104300, coords: [40.49, 9.15], continent: 'Africa' },
  { id: 'GA', name: 'Gabon', isoNumeric: '266', category: 'un-member', population: 2538000, areaKm2: 267668, coords: [11.61, -0.8], continent: 'Africa' },
  { id: 'GM', name: 'Gambia', isoNumeric: '270', category: 'un-member', population: 2759000, areaKm2: 11295, coords: [-15.31, 13.44], continent: 'Africa', isMicrostate: true, focusScale: 18 },
  { id: 'GH', name: 'Ghana', isoNumeric: '288', category: 'un-member', population: 34427000, areaKm2: 238533, coords: [-1.02, 7.95], continent: 'Africa' },
  { id: 'GN', name: 'Guinea', isoNumeric: '324', category: 'un-member', population: 14754000, areaKm2: 245857, coords: [-9.7, 9.95], continent: 'Africa' },
  { id: 'GW', name: 'Guinea-Bissau', isoNumeric: '624', category: 'un-member', population: 2201000, areaKm2: 36125, coords: [-15.18, 11.8], continent: 'Africa' },
  { id: 'KE', name: 'Kenya', isoNumeric: '404', category: 'un-member', population: 56432000, areaKm2: 580367, coords: [37.91, -0.02], continent: 'Africa' },
  { id: 'LS', name: 'Lesotho', isoNumeric: '426', category: 'un-member', population: 2337000, areaKm2: 30355, coords: [28.23, -29.61], continent: 'Africa', isMicrostate: true, focusScale: 12 },
  { id: 'LR', name: 'Liberia', isoNumeric: '430', category: 'un-member', population: 5612000, areaKm2: 111369, coords: [-9.43, 6.43], continent: 'Africa' },
  { id: 'LY', name: 'Libya', isoNumeric: '434', category: 'un-member', population: 7381000, areaKm2: 1759540, coords: [17.23, 26.34], continent: 'Africa' },
  { id: 'MG', name: 'Madagascar', isoNumeric: '450', category: 'un-member', population: 31964000, areaKm2: 587041, coords: [46.87, -18.77], continent: 'Africa' },
  { id: 'MW', name: 'Malawi', isoNumeric: '454', category: 'un-member', population: 21655000, areaKm2: 118484, coords: [34.3, -13.25], continent: 'Africa' },
  { id: 'ML', name: 'Mali', isoNumeric: '466', category: 'un-member', population: 24478000, areaKm2: 1240192, coords: [-4.0, 17.57], continent: 'Africa' },
  { id: 'MR', name: 'Mauritania', isoNumeric: '478', category: 'un-member', population: 5169000, areaKm2: 1030700, coords: [-10.94, 21.01], continent: 'Africa' },
  { id: 'MU', name: 'Mauritius', isoNumeric: '480', category: 'un-member', population: 1271000, areaKm2: 2040, coords: [57.55, -20.35], continent: 'Africa', isMicrostate: true, focusScale: 24 },
  { id: 'MA', name: 'Morocco', isoNumeric: '504', category: 'un-member', population: 38081000, areaKm2: 446550, coords: [-7.09, 31.79], continent: 'Africa' },
  { id: 'MZ', name: 'Mozambique', isoNumeric: '508', category: 'un-member', population: 34631000, areaKm2: 801590, coords: [35.53, -18.67], continent: 'Africa' },
  { id: 'NA', name: 'Namibia', isoNumeric: '516', category: 'un-member', population: 3030000, areaKm2: 825615, coords: [18.49, -22.96], continent: 'Africa' },
  { id: 'NE', name: 'Niger', isoNumeric: '562', category: 'un-member', population: 27032000, areaKm2: 1267000, coords: [8.08, 17.61], continent: 'Africa' },
  { id: 'NG', name: 'Nigeria', isoNumeric: '566', category: 'un-member', population: 232679000, areaKm2: 923768, coords: [8.68, 9.08], continent: 'Africa' },
  { id: 'RW', name: 'Rwanda', isoNumeric: '646', category: 'un-member', population: 14256000, areaKm2: 26338, coords: [29.87, -1.94], continent: 'Africa', isMicrostate: true, focusScale: 14 },
  { id: 'ST', name: 'São Tomé and Príncipe', isoNumeric: '678', category: 'un-member', population: 235000, areaKm2: 964, coords: [6.61, 0.19], continent: 'Africa', isMicrostate: true, focusScale: 28 },
  { id: 'SN', name: 'Senegal', isoNumeric: '686', category: 'un-member', population: 18501000, areaKm2: 196722, coords: [-14.45, 14.5], continent: 'Africa' },
  { id: 'SC', name: 'Seychelles', isoNumeric: '690', category: 'un-member', population: 130000, areaKm2: 459, coords: [55.49, -4.68], continent: 'Africa', isMicrostate: true, focusScale: 28 },
  { id: 'SL', name: 'Sierra Leone', isoNumeric: '694', category: 'un-member', population: 8642000, areaKm2: 71740, coords: [-11.78, 8.46], continent: 'Africa' },
  { id: 'SO', name: 'Somalia', isoNumeric: '706', category: 'un-member', population: 19009000, areaKm2: 637657, coords: [46.2, 5.15], continent: 'Africa' },
  { id: 'ZA', name: 'South Africa', isoNumeric: '710', category: 'un-member', population: 64007000, areaKm2: 1221037, coords: [22.94, -30.56], continent: 'Africa' },
  { id: 'SS', name: 'South Sudan', isoNumeric: '728', category: 'un-member', population: 11943000, areaKm2: 619745, coords: [31.31, 6.88], continent: 'Africa' },
  { id: 'SD', name: 'Sudan', isoNumeric: '729', category: 'un-member', population: 50448000, areaKm2: 1886068, coords: [30.22, 12.86], continent: 'Africa' },
  { id: 'TZ', name: 'Tanzania', isoNumeric: '834', category: 'un-member', population: 68560000, areaKm2: 945087, coords: [34.89, -6.37], continent: 'Africa' },
  { id: 'TG', name: 'Togo', isoNumeric: '768', category: 'un-member', population: 9515000, areaKm2: 56785, coords: [0.82, 8.62], continent: 'Africa' },
  { id: 'TN', name: 'Tunisia', isoNumeric: '788', category: 'un-member', population: 12277000, areaKm2: 163610, coords: [9.54, 33.89], continent: 'Africa' },
  { id: 'UG', name: 'Uganda', isoNumeric: '800', category: 'un-member', population: 50015000, areaKm2: 241038, coords: [32.29, 1.37], continent: 'Africa' },
  { id: 'ZM', name: 'Zambia', isoNumeric: '894', category: 'un-member', population: 21314000, areaKm2: 752618, coords: [27.85, -13.13], continent: 'Africa' },
  { id: 'ZW', name: 'Zimbabwe', isoNumeric: '716', category: 'un-member', population: 16634000, areaKm2: 390757, coords: [29.15, -19.02], continent: 'Africa' },

  // =========================================================================
  // ASIA — 47 UN Member States
  // =========================================================================
  { id: 'AF', name: 'Afghanistan', isoNumeric: '004', category: 'un-member', population: 42647000, areaKm2: 652230, coords: [67.71, 33.94], continent: 'Asia' },
  { id: 'AM', name: 'Armenia', isoNumeric: '051', category: 'un-member', population: 2973000, areaKm2: 29743, coords: [45.04, 40.07], continent: 'Asia', isMicrostate: true, focusScale: 12 },
  { id: 'AZ', name: 'Azerbaijan', isoNumeric: '031', category: 'un-member', population: 10336000, areaKm2: 86600, coords: [47.58, 40.14], continent: 'Asia' },
  { id: 'BH', name: 'Bahrain', isoNumeric: '048', category: 'un-member', population: 1607000, areaKm2: 786, coords: [50.56, 26.07], continent: 'Asia', isMicrostate: true, focusScale: 28 },
  { id: 'BD', name: 'Bangladesh', isoNumeric: '050', category: 'un-member', population: 173562000, areaKm2: 147570, coords: [90.36, 23.68], continent: 'Asia' },
  { id: 'BT', name: 'Bhutan', isoNumeric: '064', category: 'un-member', population: 791000, areaKm2: 38394, coords: [90.43, 27.51], continent: 'Asia' },
  { id: 'BN', name: 'Brunei', isoNumeric: '096', category: 'un-member', population: 462000, areaKm2: 5765, coords: [114.73, 4.54], continent: 'Asia', isMicrostate: true, focusScale: 20 },
  { id: 'KH', name: 'Cambodia', isoNumeric: '116', category: 'un-member', population: 17638000, areaKm2: 181035, coords: [104.99, 12.57], continent: 'Asia' },
  { id: 'CN', name: 'China', isoNumeric: '156', category: 'un-member', population: 1419321000, areaKm2: 9596961, coords: [104.2, 35.86], continent: 'Asia' },
  { id: 'CY', name: 'Cyprus', isoNumeric: '196', category: 'un-member', population: 1358000, areaKm2: 9251, coords: [33.43, 35.13], continent: 'Asia', isMicrostate: true, focusScale: 18 },
  { id: 'GE', name: 'Georgia', isoNumeric: '268', category: 'un-member', population: 3807000, areaKm2: 69700, coords: [43.36, 42.32], continent: 'Asia' },
  { id: 'IN', name: 'India', isoNumeric: '356', category: 'un-member', population: 1450935000, areaKm2: 3287263, coords: [78.96, 20.59], continent: 'Asia' },
  { id: 'ID', name: 'Indonesia', isoNumeric: '360', category: 'un-member', population: 283487000, areaKm2: 1904569, coords: [113.92, -0.79], continent: 'Asia' },
  { id: 'IR', name: 'Iran', isoNumeric: '364', category: 'un-member', population: 91567000, areaKm2: 1648195, coords: [53.69, 32.43], continent: 'Asia' },
  { id: 'IQ', name: 'Iraq', isoNumeric: '368', category: 'un-member', population: 46042000, areaKm2: 438317, coords: [43.68, 33.22], continent: 'Asia' },
  { id: 'IL', name: 'Israel', isoNumeric: '376', category: 'un-member', population: 9974000, areaKm2: 20770, coords: [34.85, 31.05], continent: 'Asia', isMicrostate: true, focusScale: 16 },
  { id: 'JP', name: 'Japan', isoNumeric: '392', category: 'un-member', population: 123753000, areaKm2: 377975, coords: [138.25, 36.2], continent: 'Asia' },
  { id: 'JO', name: 'Jordan', isoNumeric: '400', category: 'un-member', population: 11552000, areaKm2: 89342, coords: [36.24, 30.59], continent: 'Asia' },
  { id: 'KZ', name: 'Kazakhstan', isoNumeric: '398', category: 'un-member', population: 20592000, areaKm2: 2724900, coords: [66.92, 48.02], continent: 'Asia' },
  { id: 'KW', name: 'Kuwait', isoNumeric: '414', category: 'un-member', population: 4934000, areaKm2: 17818, coords: [47.48, 29.31], continent: 'Asia', isMicrostate: true, focusScale: 16 },
  { id: 'KG', name: 'Kyrgyzstan', isoNumeric: '417', category: 'un-member', population: 7186000, areaKm2: 199951, coords: [74.77, 41.2], continent: 'Asia' },
  { id: 'LA', name: 'Laos', isoNumeric: '418', category: 'un-member', population: 7769000, areaKm2: 236800, coords: [102.5, 19.86], continent: 'Asia' },
  { id: 'LB', name: 'Lebanon', isoNumeric: '422', category: 'un-member', population: 5805000, areaKm2: 10452, coords: [35.86, 33.85], continent: 'Asia', isMicrostate: true, focusScale: 18 },
  { id: 'MY', name: 'Malaysia', isoNumeric: '458', category: 'un-member', population: 35557000, areaKm2: 330803, coords: [101.98, 4.21], continent: 'Asia' },
  { id: 'MV', name: 'Maldives', isoNumeric: '462', category: 'un-member', population: 527000, areaKm2: 298, coords: [73.22, 3.2], continent: 'Asia', isMicrostate: true, focusScale: 24 },
  { id: 'MN', name: 'Mongolia', isoNumeric: '496', category: 'un-member', population: 3475000, areaKm2: 1564110, coords: [103.85, 46.86], continent: 'Asia' },
  { id: 'MM', name: 'Myanmar', isoNumeric: '104', category: 'un-member', population: 54500000, areaKm2: 676578, coords: [95.96, 21.91], continent: 'Asia' },
  { id: 'NP', name: 'Nepal', isoNumeric: '524', category: 'un-member', population: 29651000, areaKm2: 147181, coords: [84.12, 28.39], continent: 'Asia' },
  { id: 'KP', name: 'North Korea', isoNumeric: '408', category: 'un-member', population: 26498000, areaKm2: 120538, coords: [127.51, 40.34], continent: 'Asia' },
  { id: 'OM', name: 'Oman', isoNumeric: '512', category: 'un-member', population: 5281000, areaKm2: 309500, coords: [55.98, 21.47], continent: 'Asia' },
  { id: 'PK', name: 'Pakistan', isoNumeric: '586', category: 'un-member', population: 251269000, areaKm2: 881913, coords: [69.35, 30.38], continent: 'Asia' },
  { id: 'PH', name: 'Philippines', isoNumeric: '608', category: 'un-member', population: 115843000, areaKm2: 300000, coords: [121.77, 12.88], continent: 'Asia' },
  { id: 'QA', name: 'Qatar', isoNumeric: '634', category: 'un-member', population: 3048000, areaKm2: 11586, coords: [51.18, 25.35], continent: 'Asia', isMicrostate: true, focusScale: 18 },
  { id: 'SA', name: 'Saudi Arabia', isoNumeric: '682', category: 'un-member', population: 33962000, areaKm2: 2149690, coords: [45.08, 23.89], continent: 'Asia' },
  { id: 'SG', name: 'Singapore', isoNumeric: '702', category: 'un-member', population: 6036000, areaKm2: 735, coords: [103.82, 1.35], continent: 'Asia', isMicrostate: true, focusScale: 32 },
  { id: 'KR', name: 'South Korea', isoNumeric: '410', category: 'un-member', population: 51717000, areaKm2: 100210, coords: [127.77, 35.91], continent: 'Asia' },
  { id: 'LK', name: 'Sri Lanka', isoNumeric: '144', category: 'un-member', population: 23103000, areaKm2: 65610, coords: [80.77, 7.87], continent: 'Asia' },
  { id: 'SY', name: 'Syria', isoNumeric: '760', category: 'un-member', population: 24672000, areaKm2: 185180, coords: [38.99, 34.8], continent: 'Asia' },
  { id: 'TJ', name: 'Tajikistan', isoNumeric: '762', category: 'un-member', population: 10590000, areaKm2: 143100, coords: [71.28, 38.86], continent: 'Asia' },
  { id: 'TH', name: 'Thailand', isoNumeric: '764', category: 'un-member', population: 71668000, areaKm2: 513120, coords: [100.99, 15.87], continent: 'Asia' },
  { id: 'TL', name: 'Timor-Leste', isoNumeric: '626', category: 'un-member', population: 1400000, areaKm2: 14874, coords: [125.73, -8.87], continent: 'Asia', isMicrostate: true, focusScale: 16 },
  { id: 'TR', name: 'Turkey', isoNumeric: '792', category: 'un-member', population: 87473000, areaKm2: 783562, coords: [35.24, 38.96], continent: 'Asia' },
  { id: 'TM', name: 'Turkmenistan', isoNumeric: '795', category: 'un-member', population: 7494000, areaKm2: 488100, coords: [59.56, 38.97], continent: 'Asia' },
  { id: 'AE', name: 'United Arab Emirates', isoNumeric: '784', category: 'un-member', population: 11027000, areaKm2: 83600, coords: [53.85, 23.42], continent: 'Asia' },
  { id: 'UZ', name: 'Uzbekistan', isoNumeric: '860', category: 'un-member', population: 36361000, areaKm2: 447400, coords: [64.59, 41.38], continent: 'Asia' },
  { id: 'VN', name: 'Vietnam', isoNumeric: '704', category: 'un-member', population: 100987000, areaKm2: 331212, coords: [108.28, 14.06], continent: 'Asia' },
  { id: 'YE', name: 'Yemen', isoNumeric: '887', category: 'un-member', population: 40583000, areaKm2: 527968, coords: [48.52, 15.55], continent: 'Asia' },

  // =========================================================================
  // EUROPE — 43 UN Member States
  // =========================================================================
  { id: 'AL', name: 'Albania', isoNumeric: '008', category: 'un-member', population: 2791000, areaKm2: 28748, coords: [20.17, 41.15], continent: 'Europe' },
  { id: 'AD', name: 'Andorra', isoNumeric: '020', category: 'un-member', population: 81900, areaKm2: 468, coords: [1.52, 42.51], continent: 'Europe', isMicrostate: true, focusScale: 30 },
  { id: 'AT', name: 'Austria', isoNumeric: '040', category: 'un-member', population: 9120000, areaKm2: 83879, coords: [14.55, 47.52], continent: 'Europe' },
  { id: 'BY', name: 'Belarus', isoNumeric: '112', category: 'un-member', population: 9056000, areaKm2: 207600, coords: [27.95, 53.71], continent: 'Europe' },
  { id: 'BE', name: 'Belgium', isoNumeric: '056', category: 'un-member', population: 11738000, areaKm2: 30528, coords: [4.47, 50.5], continent: 'Europe' },
  { id: 'BA', name: 'Bosnia and Herzegovina', isoNumeric: '070', category: 'un-member', population: 3164000, areaKm2: 51209, coords: [17.68, 43.92], continent: 'Europe' },
  { id: 'BG', name: 'Bulgaria', isoNumeric: '100', category: 'un-member', population: 6757000, areaKm2: 110879, coords: [25.49, 42.73], continent: 'Europe' },
  { id: 'HR', name: 'Croatia', isoNumeric: '191', category: 'un-member', population: 3875000, areaKm2: 56594, coords: [15.2, 45.1], continent: 'Europe' },
  { id: 'CZ', name: 'Czechia', isoNumeric: '203', category: 'un-member', population: 10735000, areaKm2: 78865, coords: [15.47, 49.82], continent: 'Europe' },
  { id: 'DK', name: 'Denmark', isoNumeric: '208', category: 'un-member', population: 5977000, areaKm2: 42933, coords: [9.5, 56.26], continent: 'Europe' },
  { id: 'EE', name: 'Estonia', isoNumeric: '233', category: 'un-member', population: 1360000, areaKm2: 45227, coords: [25.01, 58.6], continent: 'Europe' },
  { id: 'FI', name: 'Finland', isoNumeric: '246', category: 'un-member', population: 5617000, areaKm2: 338424, coords: [25.75, 61.92], continent: 'Europe' },
  { id: 'FR', name: 'France', isoNumeric: '250', category: 'un-member', population: 66548000, areaKm2: 551695, coords: [2.21, 46.23], continent: 'Europe' },
  { id: 'DE', name: 'Germany', isoNumeric: '276', category: 'un-member', population: 84552000, areaKm2: 357114, coords: [10.45, 51.17], continent: 'Europe' },
  { id: 'GR', name: 'Greece', isoNumeric: '300', category: 'un-member', population: 10047000, areaKm2: 131957, coords: [21.82, 39.07], continent: 'Europe' },
  { id: 'HU', name: 'Hungary', isoNumeric: '348', category: 'un-member', population: 9676000, areaKm2: 93028, coords: [19.5, 47.16], continent: 'Europe' },
  { id: 'IS', name: 'Iceland', isoNumeric: '352', category: 'un-member', population: 393000, areaKm2: 103000, coords: [-19.02, 64.96], continent: 'Europe' },
  { id: 'IE', name: 'Ireland', isoNumeric: '372', category: 'un-member', population: 5255000, areaKm2: 70273, coords: [-8.24, 53.41], continent: 'Europe' },
  { id: 'IT', name: 'Italy', isoNumeric: '380', category: 'un-member', population: 59342000, areaKm2: 301340, coords: [12.57, 41.87], continent: 'Europe' },
  { id: 'LV', name: 'Latvia', isoNumeric: '428', category: 'un-member', population: 1871000, areaKm2: 64559, coords: [24.6, 56.88], continent: 'Europe' },
  { id: 'LI', name: 'Liechtenstein', isoNumeric: '438', category: 'un-member', population: 39870, areaKm2: 160, coords: [9.56, 47.17], continent: 'Europe', isMicrostate: true, focusScale: 32 },
  { id: 'LT', name: 'Lithuania', isoNumeric: '440', category: 'un-member', population: 2859000, areaKm2: 65300, coords: [23.88, 55.17], continent: 'Europe' },
  { id: 'LU', name: 'Luxembourg', isoNumeric: '442', category: 'un-member', population: 673000, areaKm2: 2586, coords: [6.13, 49.82], continent: 'Europe', isMicrostate: true, focusScale: 24 },
  { id: 'MT', name: 'Malta', isoNumeric: '470', category: 'un-member', population: 539000, areaKm2: 316, coords: [14.38, 35.94], continent: 'Europe', isMicrostate: true, focusScale: 30 },
  { id: 'MD', name: 'Moldova', isoNumeric: '498', category: 'un-member', population: 3034000, areaKm2: 33846, coords: [28.37, 47.41], continent: 'Europe' },
  { id: 'MC', name: 'Monaco', isoNumeric: '492', category: 'un-member', population: 38630, areaKm2: 2, coords: [7.42, 43.74], continent: 'Europe', isMicrostate: true, focusScale: 40 },
  { id: 'ME', name: 'Montenegro', isoNumeric: '499', category: 'un-member', population: 638000, areaKm2: 13812, coords: [19.37, 42.71], continent: 'Europe', isMicrostate: true, focusScale: 16 },
  { id: 'NL', name: 'Netherlands', isoNumeric: '528', category: 'un-member', population: 18228000, areaKm2: 41850, coords: [5.29, 52.13], continent: 'Europe' },
  { id: 'MK', name: 'North Macedonia', isoNumeric: '807', category: 'un-member', population: 1823000, areaKm2: 25713, coords: [21.75, 41.61], continent: 'Europe', isMicrostate: true, focusScale: 14 },
  { id: 'NO', name: 'Norway', isoNumeric: '578', category: 'un-member', population: 5576000, areaKm2: 323802, coords: [8.47, 60.47], continent: 'Europe' },
  { id: 'PL', name: 'Poland', isoNumeric: '616', category: 'un-member', population: 38539000, areaKm2: 312696, coords: [19.15, 51.92], continent: 'Europe' },
  { id: 'PT', name: 'Portugal', isoNumeric: '620', category: 'un-member', population: 10425000, areaKm2: 92212, coords: [-8.22, 39.4], continent: 'Europe' },
  { id: 'RO', name: 'Romania', isoNumeric: '642', category: 'un-member', population: 19015000, areaKm2: 238397, coords: [24.97, 45.94], continent: 'Europe' },
  { id: 'RU', name: 'Russia', isoNumeric: '643', category: 'un-member', population: 144820000, areaKm2: 17098246, coords: [105.32, 61.52], continent: 'Europe' },
  { id: 'SM', name: 'San Marino', isoNumeric: '674', category: 'un-member', population: 33580, areaKm2: 61, coords: [12.46, 43.94], continent: 'Europe', isMicrostate: true, focusScale: 34 },
  { id: 'RS', name: 'Serbia', isoNumeric: '688', category: 'un-member', population: 6736000, areaKm2: 77474, coords: [21.01, 44.02], continent: 'Europe' },
  { id: 'SK', name: 'Slovakia', isoNumeric: '703', category: 'un-member', population: 5506000, areaKm2: 49035, coords: [19.7, 48.67], continent: 'Europe' },
  { id: 'SI', name: 'Slovenia', isoNumeric: '705', category: 'un-member', population: 2118000, areaKm2: 20273, coords: [14.99, 46.15], continent: 'Europe', isMicrostate: true, focusScale: 16 },
  { id: 'ES', name: 'Spain', isoNumeric: '724', category: 'un-member', population: 47910000, areaKm2: 505990, coords: [-3.75, 40.46], continent: 'Europe' },
  { id: 'SE', name: 'Sweden', isoNumeric: '752', category: 'un-member', population: 10606000, areaKm2: 450295, coords: [18.64, 60.13], continent: 'Europe' },
  { id: 'CH', name: 'Switzerland', isoNumeric: '756', category: 'un-member', population: 8921000, areaKm2: 41284, coords: [8.23, 46.82], continent: 'Europe' },
  { id: 'UA', name: 'Ukraine', isoNumeric: '804', category: 'un-member', population: 37860000, areaKm2: 603500, coords: [31.17, 48.38], continent: 'Europe' },
  { id: 'GB', name: 'United Kingdom', isoNumeric: '826', category: 'un-member', population: 69138000, areaKm2: 242495, coords: [-3.44, 55.38], continent: 'Europe' },

  // =========================================================================
  // NORTH AMERICA — 23 UN Member States
  // =========================================================================
  { id: 'AG', name: 'Antigua and Barbuda', isoNumeric: '028', category: 'un-member', population: 93800, areaKm2: 442, coords: [-61.8, 17.06], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'BS', name: 'Bahamas', isoNumeric: '044', category: 'un-member', population: 401000, areaKm2: 13943, coords: [-77.4, 25.03], continent: 'North America', isMicrostate: true, focusScale: 12 },
  { id: 'BB', name: 'Barbados', isoNumeric: '052', category: 'un-member', population: 282000, areaKm2: 430, coords: [-59.54, 13.19], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'BZ', name: 'Belize', isoNumeric: '084', category: 'un-member', population: 417000, areaKm2: 22966, coords: [-88.5, 17.19], continent: 'North America' },
  { id: 'CA', name: 'Canada', isoNumeric: '124', category: 'un-member', population: 39742000, areaKm2: 9984670, coords: [-106.35, 56.13], continent: 'North America' },
  { id: 'CR', name: 'Costa Rica', isoNumeric: '188', category: 'un-member', population: 5129000, areaKm2: 51100, coords: [-83.75, 9.75], continent: 'North America' },
  { id: 'CU', name: 'Cuba', isoNumeric: '192', category: 'un-member', population: 10979000, areaKm2: 109884, coords: [-77.78, 21.52], continent: 'North America' },
  { id: 'DM', name: 'Dominica', isoNumeric: '212', category: 'un-member', population: 66200, areaKm2: 751, coords: [-61.37, 15.41], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'DO', name: 'Dominican Republic', isoNumeric: '214', category: 'un-member', population: 11427000, areaKm2: 48671, coords: [-70.16, 18.74], continent: 'North America' },
  { id: 'SV', name: 'El Salvador', isoNumeric: '222', category: 'un-member', population: 6338000, areaKm2: 21041, coords: [-88.9, 13.79], continent: 'North America', isMicrostate: true, focusScale: 16 },
  { id: 'GD', name: 'Grenada', isoNumeric: '308', category: 'un-member', population: 117000, areaKm2: 344, coords: [-61.68, 12.12], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'GT', name: 'Guatemala', isoNumeric: '320', category: 'un-member', population: 18406000, areaKm2: 108889, coords: [-90.23, 15.78], continent: 'North America' },
  { id: 'HT', name: 'Haiti', isoNumeric: '332', category: 'un-member', population: 11772000, areaKm2: 27750, coords: [-72.29, 18.97], continent: 'North America' },
  { id: 'HN', name: 'Honduras', isoNumeric: '340', category: 'un-member', population: 10825000, areaKm2: 112492, coords: [-86.24, 15.2], continent: 'North America' },
  { id: 'JM', name: 'Jamaica', isoNumeric: '388', category: 'un-member', population: 2839000, areaKm2: 10991, coords: [-77.3, 18.11], continent: 'North America', isMicrostate: true, focusScale: 18 },
  { id: 'MX', name: 'Mexico', isoNumeric: '484', category: 'un-member', population: 130861000, areaKm2: 1964375, coords: [-102.55, 23.63], continent: 'North America' },
  { id: 'NI', name: 'Nicaragua', isoNumeric: '558', category: 'un-member', population: 6916000, areaKm2: 130373, coords: [-85.21, 12.87], continent: 'North America' },
  { id: 'PA', name: 'Panama', isoNumeric: '591', category: 'un-member', population: 4515000, areaKm2: 75417, coords: [-80.78, 8.54], continent: 'North America' },
  { id: 'KN', name: 'Saint Kitts and Nevis', isoNumeric: '659', category: 'un-member', population: 46840, areaKm2: 261, coords: [-62.78, 17.36], continent: 'North America', isMicrostate: true, focusScale: 30 },
  { id: 'LC', name: 'Saint Lucia', isoNumeric: '662', category: 'un-member', population: 179700, areaKm2: 616, coords: [-60.98, 13.91], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'VC', name: 'Saint Vincent and the Grenadines', isoNumeric: '670', category: 'un-member', population: 100600, areaKm2: 389, coords: [-61.29, 12.98], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'TT', name: 'Trinidad and Tobago', isoNumeric: '780', category: 'un-member', population: 1507000, areaKm2: 5130, coords: [-61.22, 10.69], continent: 'North America', isMicrostate: true, focusScale: 20 },
  { id: 'US', name: 'United States', isoNumeric: '840', category: 'un-member', population: 345426000, areaKm2: 9833517, coords: [-95.71, 37.09], continent: 'North America' },

  // =========================================================================
  // SOUTH AMERICA — 12 UN Member States
  // =========================================================================
  { id: 'AR', name: 'Argentina', isoNumeric: '032', category: 'un-member', population: 45696000, areaKm2: 2780400, coords: [-63.62, -38.42], continent: 'South America' },
  { id: 'BO', name: 'Bolivia', isoNumeric: '068', category: 'un-member', population: 12413000, areaKm2: 1098581, coords: [-63.59, -16.29], continent: 'South America' },
  { id: 'BR', name: 'Brazil', isoNumeric: '076', category: 'un-member', population: 211998000, areaKm2: 8515767, coords: [-51.93, -14.24], continent: 'South America' },
  { id: 'CL', name: 'Chile', isoNumeric: '152', category: 'un-member', population: 19764000, areaKm2: 756102, coords: [-71.54, -35.68], continent: 'South America' },
  { id: 'CO', name: 'Colombia', isoNumeric: '170', category: 'un-member', population: 52886000, areaKm2: 1141748, coords: [-74.3, 4.57], continent: 'South America' },
  { id: 'EC', name: 'Ecuador', isoNumeric: '218', category: 'un-member', population: 18135000, areaKm2: 276841, coords: [-78.18, -1.83], continent: 'South America' },
  { id: 'GY', name: 'Guyana', isoNumeric: '328', category: 'un-member', population: 831000, areaKm2: 214969, coords: [-58.93, 4.86], continent: 'South America' },
  { id: 'PY', name: 'Paraguay', isoNumeric: '600', category: 'un-member', population: 6929000, areaKm2: 406752, coords: [-58.44, -23.44], continent: 'South America' },
  { id: 'PE', name: 'Peru', isoNumeric: '604', category: 'un-member', population: 34217000, areaKm2: 1285216, coords: [-75.02, -9.19], continent: 'South America' },
  { id: 'SR', name: 'Suriname', isoNumeric: '740', category: 'un-member', population: 634000, areaKm2: 163820, coords: [-56.03, 3.92], continent: 'South America' },
  { id: 'UY', name: 'Uruguay', isoNumeric: '858', category: 'un-member', population: 3386000, areaKm2: 176215, coords: [-55.77, -32.52], continent: 'South America' },
  { id: 'VE', name: 'Venezuela', isoNumeric: '862', category: 'un-member', population: 28405000, areaKm2: 916445, coords: [-66.59, 6.42], continent: 'South America' },

  // =========================================================================
  // OCEANIA — 14 UN Member States
  // =========================================================================
  { id: 'AU', name: 'Australia', isoNumeric: '036', category: 'un-member', population: 26713000, areaKm2: 7692024, coords: [133.78, -25.27], continent: 'Oceania' },
  { id: 'FJ', name: 'Fiji', isoNumeric: '242', category: 'un-member', population: 928000, areaKm2: 18274, coords: [178.07, -17.71], continent: 'Oceania', isMicrostate: true, focusScale: 16 },
  { id: 'KI', name: 'Kiribati', isoNumeric: '296', category: 'un-member', population: 134000, areaKm2: 811, coords: [-157.36, 1.87], continent: 'Oceania', isMicrostate: true, focusScale: 16 },
  { id: 'MH', name: 'Marshall Islands', isoNumeric: '584', category: 'un-member', population: 37500, areaKm2: 181, coords: [171.18, 7.13], continent: 'Oceania', isMicrostate: true, focusScale: 18 },
  { id: 'FM', name: 'Micronesia', isoNumeric: '583', category: 'un-member', population: 113000, areaKm2: 702, coords: [158.21, 6.92], continent: 'Oceania', isMicrostate: true, focusScale: 18 },
  { id: 'NR', name: 'Nauru', isoNumeric: '520', category: 'un-member', population: 11900, areaKm2: 21, coords: [166.93, -0.52], continent: 'Oceania', isMicrostate: true, focusScale: 32 },
  { id: 'NZ', name: 'New Zealand', isoNumeric: '554', category: 'un-member', population: 5213000, areaKm2: 268021, coords: [174.89, -40.9], continent: 'Oceania' },
  { id: 'PW', name: 'Palau', isoNumeric: '585', category: 'un-member', population: 17690, areaKm2: 459, coords: [134.58, 7.52], continent: 'Oceania', isMicrostate: true, focusScale: 24 },
  { id: 'PG', name: 'Papua New Guinea', isoNumeric: '598', category: 'un-member', population: 10576000, areaKm2: 462840, coords: [143.96, -6.31], continent: 'Oceania' },
  { id: 'WS', name: 'Samoa', isoNumeric: '882', category: 'un-member', population: 218000, areaKm2: 2842, coords: [-172.1, -13.76], continent: 'Oceania', isMicrostate: true, focusScale: 22 },
  { id: 'SB', name: 'Solomon Islands', isoNumeric: '090', category: 'un-member', population: 819000, areaKm2: 28896, coords: [160.16, -9.65], continent: 'Oceania', isMicrostate: true, focusScale: 14 },
  { id: 'TO', name: 'Tonga', isoNumeric: '776', category: 'un-member', population: 104000, areaKm2: 747, coords: [-175.2, -21.18], continent: 'Oceania', isMicrostate: true, focusScale: 24 },
  { id: 'TV', name: 'Tuvalu', isoNumeric: '798', category: 'un-member', population: 9640, areaKm2: 26, coords: [179.2, -8.52], continent: 'Oceania', isMicrostate: true, focusScale: 28 },
  { id: 'VU', name: 'Vanuatu', isoNumeric: '548', category: 'un-member', population: 327000, areaKm2: 12189, coords: [166.96, -15.38], continent: 'Oceania', isMicrostate: true, focusScale: 18 },

  // =========================================================================
  // 4 NON-UN COUNTRIES (Total Countries = 193 + 4 = 197)
  // =========================================================================
  { id: 'VA', name: 'Vatican City', isoNumeric: '336', category: 'non-un-country', population: 882, areaKm2: 0.49, coords: [12.45, 41.9], continent: 'Europe', isMicrostate: true, focusScale: 42 },
  { id: 'PS', name: 'Palestine', isoNumeric: '275', category: 'non-un-country', population: 5495000, areaKm2: 6020, coords: [35.23, 31.95], continent: 'Asia', isMicrostate: true, focusScale: 18 },
  { id: 'XK', name: 'Kosovo', category: 'non-un-country', topoName: 'Kosovo', population: 1684000, areaKm2: 10887, coords: [20.9, 42.6], continent: 'Europe', isMicrostate: true, focusScale: 18 },
  { id: 'TW', name: 'Taiwan', isoNumeric: '158', category: 'non-un-country', population: 23213000, areaKm2: 36197, coords: [120.96, 23.7], continent: 'Asia' },

  // =========================================================================
  // 50 INHABITED TERRITORIES (Total Places = 197 + 50 = 247)
  // =========================================================================
  { id: 'GL', name: 'Greenland', isoNumeric: '304', category: 'territory', parent: 'Denmark', population: 56860, areaKm2: 2166086, coords: [-42.6, 71.71], continent: 'North America' },
  { id: 'FO', name: 'Faroe Islands', isoNumeric: '234', category: 'territory', parent: 'Denmark', population: 54700, areaKm2: 1393, coords: [-6.91, 61.89], continent: 'Europe', isMicrostate: true, focusScale: 20 },
  { id: 'HK', name: 'Hong Kong', isoNumeric: '344', category: 'territory', parent: 'China', population: 7414000, areaKm2: 1114, coords: [114.17, 22.32], continent: 'Asia', isMicrostate: true, focusScale: 30 },
  { id: 'MO', name: 'Macao', isoNumeric: '446', category: 'territory', parent: 'China', population: 720000, areaKm2: 33, coords: [113.54, 22.19], continent: 'Asia', isMicrostate: true, focusScale: 34 },
  { id: 'PR', name: 'Puerto Rico', isoNumeric: '630', category: 'territory', parent: 'United States', population: 3242000, areaKm2: 9104, coords: [-66.59, 18.22], continent: 'North America', isMicrostate: true, focusScale: 18 },
  { id: 'GU', name: 'Guam', isoNumeric: '316', category: 'territory', parent: 'United States', population: 167700, areaKm2: 544, coords: [144.79, 13.44], continent: 'Oceania', isMicrostate: true, focusScale: 26 },
  { id: 'VI', name: 'U.S. Virgin Islands', isoNumeric: '850', category: 'territory', parent: 'United States', population: 84900, areaKm2: 346, coords: [-64.9, 18.34], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'AS', name: 'American Samoa', isoNumeric: '016', category: 'territory', parent: 'United States', population: 46760, areaKm2: 199, coords: [-170.7, -14.27], continent: 'Oceania', isMicrostate: true, focusScale: 26 },
  { id: 'MP', name: 'Northern Mariana Islands', isoNumeric: '580', category: 'territory', parent: 'United States', population: 44280, areaKm2: 464, coords: [145.67, 15.1], continent: 'Oceania', isMicrostate: true, focusScale: 24 },
  { id: 'AW', name: 'Aruba', isoNumeric: '533', category: 'territory', parent: 'Netherlands', population: 108000, areaKm2: 180, coords: [-69.97, 12.52], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'CW', name: 'Curaçao', isoNumeric: '531', category: 'territory', parent: 'Netherlands', population: 185400, areaKm2: 444, coords: [-68.99, 12.17], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'SX', name: 'Sint Maarten', isoNumeric: '534', category: 'territory', parent: 'Netherlands', population: 43350, areaKm2: 34, coords: [-63.05, 18.04], continent: 'North America', isMicrostate: true, focusScale: 34 },
  { id: 'BQ', name: 'Caribbean Netherlands', category: 'territory', parent: 'Netherlands', population: 29990, areaKm2: 328, coords: [-68.26, 12.18], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'GF', name: 'French Guiana', category: 'territory', parent: 'France', population: 308500, areaKm2: 83534, coords: [-53.13, 3.93], continent: 'South America', isMicrostate: true, focusScale: 10 },
  { id: 'GP', name: 'Guadeloupe', category: 'territory', parent: 'France', population: 375100, areaKm2: 1628, coords: [-61.55, 16.26], continent: 'North America', isMicrostate: true, focusScale: 26 },
  { id: 'MQ', name: 'Martinique', category: 'territory', parent: 'France', population: 343200, areaKm2: 1128, coords: [-61.02, 14.64], continent: 'North America', isMicrostate: true, focusScale: 26 },
  { id: 'RE', name: 'Réunion', category: 'territory', parent: 'France', population: 878500, areaKm2: 2512, coords: [55.54, -21.12], continent: 'Africa', isMicrostate: true, focusScale: 24 },
  { id: 'YT', name: 'Mayotte', category: 'territory', parent: 'France', population: 326500, areaKm2: 374, coords: [45.17, -12.83], continent: 'Africa', isMicrostate: true, focusScale: 26 },
  { id: 'NC', name: 'New Caledonia', isoNumeric: '540', category: 'territory', parent: 'France', population: 292600, areaKm2: 18575, coords: [165.62, -20.9], continent: 'Oceania', isMicrostate: true, focusScale: 14 },
  { id: 'PF', name: 'French Polynesia', isoNumeric: '258', category: 'territory', parent: 'France', population: 281800, areaKm2: 4167, coords: [-149.41, -17.68], continent: 'Oceania', isMicrostate: true, focusScale: 14 },
  { id: 'PM', name: 'Saint Pierre and Miquelon', isoNumeric: '666', category: 'territory', parent: 'France', population: 5630, areaKm2: 242, coords: [-56.27, 46.88], continent: 'North America', isMicrostate: true, focusScale: 26 },
  { id: 'WF', name: 'Wallis and Futuna', isoNumeric: '876', category: 'territory', parent: 'France', population: 11280, areaKm2: 142, coords: [-176.2, -13.28], continent: 'Oceania', isMicrostate: true, focusScale: 26 },
  { id: 'MF', name: 'Saint Martin', isoNumeric: '663', category: 'territory', parent: 'France', population: 26130, areaKm2: 53, coords: [-63.06, 18.08], continent: 'North America', isMicrostate: true, focusScale: 34 },
  { id: 'BL', name: 'Saint Barthélemy', isoNumeric: '652', category: 'territory', parent: 'France', population: 11250, areaKm2: 25, coords: [-62.83, 17.9], continent: 'North America', isMicrostate: true, focusScale: 34 },
  { id: 'BM', name: 'Bermuda', isoNumeric: '060', category: 'territory', parent: 'United Kingdom', population: 64630, areaKm2: 54, coords: [-64.75, 32.31], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'KY', name: 'Cayman Islands', isoNumeric: '136', category: 'territory', parent: 'United Kingdom', population: 74460, areaKm2: 264, coords: [-81.25, 19.31], continent: 'North America', isMicrostate: true, focusScale: 24 },
  { id: 'VG', name: 'British Virgin Islands', isoNumeric: '092', category: 'territory', parent: 'United Kingdom', population: 39470, areaKm2: 151, coords: [-64.64, 18.42], continent: 'North America', isMicrostate: true, focusScale: 28 },
  { id: 'TC', name: 'Turks and Caicos Islands', isoNumeric: '796', category: 'territory', parent: 'United Kingdom', population: 46530, areaKm2: 948, coords: [-71.8, 21.69], continent: 'North America', isMicrostate: true, focusScale: 22 },
  { id: 'AI', name: 'Anguilla', isoNumeric: '660', category: 'territory', parent: 'United Kingdom', population: 14590, areaKm2: 91, coords: [-63.07, 18.22], continent: 'North America', isMicrostate: true, focusScale: 32 },
  { id: 'MS', name: 'Montserrat', isoNumeric: '500', category: 'territory', parent: 'United Kingdom', population: 4390, areaKm2: 102, coords: [-62.19, 16.74], continent: 'North America', isMicrostate: true, focusScale: 32 },
  { id: 'GI', name: 'Gibraltar', category: 'territory', parent: 'United Kingdom', population: 39330, areaKm2: 6.8, coords: [-5.35, 36.14], continent: 'Europe', isMicrostate: true, focusScale: 34 },
  { id: 'FK', name: 'Falkland Islands', isoNumeric: '238', category: 'territory', parent: 'United Kingdom', population: 3470, areaKm2: 12173, coords: [-59.52, -51.8], continent: 'South America', isMicrostate: true, focusScale: 14 },
  { id: 'SH', name: 'Saint Helena', isoNumeric: '654', category: 'territory', parent: 'United Kingdom', population: 5230, areaKm2: 394, coords: [-5.71, -15.97], continent: 'Africa', isMicrostate: true, focusScale: 24 },
  { id: 'PN', name: 'Pitcairn Islands', isoNumeric: '612', category: 'territory', parent: 'United Kingdom', population: 47, areaKm2: 47, coords: [-128.32, -24.38], continent: 'Oceania', isMicrostate: true, focusScale: 24 },
  { id: 'IM', name: 'Isle of Man', isoNumeric: '833', category: 'territory', parent: 'United Kingdom', population: 84160, areaKm2: 572, coords: [-4.55, 54.24], continent: 'Europe', isMicrostate: true, focusScale: 24 },
  { id: 'JE', name: 'Jersey', isoNumeric: '832', category: 'territory', parent: 'United Kingdom', population: 103800, areaKm2: 118, coords: [-2.13, 49.21], continent: 'Europe', isMicrostate: true, focusScale: 30 },
  { id: 'GG', name: 'Guernsey', isoNumeric: '831', category: 'territory', parent: 'United Kingdom', population: 67330, areaKm2: 65, coords: [-2.59, 49.47], continent: 'Europe', isMicrostate: true, focusScale: 30 },
  { id: 'AX', name: 'Åland Islands', isoNumeric: '248', category: 'territory', parent: 'Finland', population: 30540, areaKm2: 1580, coords: [20.0, 60.18], continent: 'Europe', isMicrostate: true, focusScale: 22 },
  { id: 'SJ', name: 'Svalbard', category: 'territory', parent: 'Norway', population: 2530, areaKm2: 61022, coords: [16.5, 78.22], continent: 'Europe', isMicrostate: true, focusScale: 10 },
  { id: 'CK', name: 'Cook Islands', isoNumeric: '184', category: 'territory', parent: 'New Zealand', population: 13730, areaKm2: 236, coords: [-159.78, -21.24], continent: 'Oceania', isMicrostate: true, focusScale: 24 },
  { id: 'NU', name: 'Niue', isoNumeric: '570', category: 'territory', parent: 'New Zealand', population: 1819, areaKm2: 260, coords: [-169.87, -19.05], continent: 'Oceania', isMicrostate: true, focusScale: 24 },
  { id: 'TK', name: 'Tokelau', category: 'territory', parent: 'New Zealand', population: 2506, areaKm2: 12, coords: [-171.85, -9.2], continent: 'Oceania', isMicrostate: true, focusScale: 24 },
  { id: 'NF', name: 'Norfolk Island', isoNumeric: '574', category: 'territory', parent: 'Australia', population: 2188, areaKm2: 35, coords: [167.95, -29.04], continent: 'Oceania', isMicrostate: true, focusScale: 26 },
  { id: 'CX', name: 'Christmas Island', category: 'territory', parent: 'Australia', population: 1692, areaKm2: 135, coords: [105.63, -10.45], continent: 'Asia', isMicrostate: true, focusScale: 26 },
  { id: 'CC', name: 'Cocos (Keeling) Islands', category: 'territory', parent: 'Australia', population: 593, areaKm2: 14, coords: [96.83, -12.16], continent: 'Asia', isMicrostate: true, focusScale: 26 },
  { id: 'EH', name: 'Western Sahara', isoNumeric: '732', category: 'territory', parent: 'Disputed', population: 590500, areaKm2: 266000, coords: [-12.89, 24.22], continent: 'Africa' },
  { id: 'AZO', name: 'Azores', category: 'territory', parent: 'Portugal', population: 241000, areaKm2: 2351, coords: [-25.68, 37.74], continent: 'Europe', isMicrostate: true, focusScale: 18 },
  { id: 'MAD', name: 'Madeira', category: 'territory', parent: 'Portugal', population: 256600, areaKm2: 801, coords: [-16.95, 32.76], continent: 'Africa', isMicrostate: true, focusScale: 22 },
  { id: 'CAN', name: 'Canary Islands', category: 'territory', parent: 'Spain', population: 2238000, areaKm2: 7493, coords: [-15.43, 28.29], continent: 'Africa', isMicrostate: true, focusScale: 16 },
  { id: 'SBA', name: 'Akrotiri and Dhekelia', category: 'territory', parent: 'United Kingdom', population: 18195, areaKm2: 254, coords: [32.98, 34.67], continent: 'Asia', isMicrostate: true, focusScale: 26 },
];

export const PLACE_BY_ID: Record<string, Place> = Object.fromEntries(
  PLACES.map((p) => [p.id, p])
);

export const PLACE_BY_ISO_NUMERIC: Record<string, Place> = Object.fromEntries(
  PLACES.filter((p) => p.isoNumeric).map((p) => [p.isoNumeric!, p])
);

export const PLACE_BY_TOPO_NAME: Record<string, Place> = Object.fromEntries(
  PLACES.filter((p) => p.topoName).map((p) => [p.topoName!.toLowerCase(), p])
);

export function formatPopulation(pop: number): string {
  if (pop >= 1_000_000_000) {
    return `${(pop / 1_000_000_000).toFixed(2)}B`;
  }
  if (pop >= 1_000_000) {
    return `${(pop / 1_000_000).toFixed(pop >= 10_000_000 ? 1 : 2)}M`;
  }
  if (pop >= 10_000) {
    return `${Math.round(pop / 1_000).toLocaleString()}K`;
  }
  return pop.toLocaleString();
}

export function formatArea(areaKm2: number): string {
  if (areaKm2 < 10) {
    return `${areaKm2.toFixed(areaKm2 < 1 ? 2 : 1)} km²`;
  }
  return `${Math.round(areaKm2).toLocaleString()} km²`;
}

export function getCategoryLabel(place: Place): string {
  if (place.category === 'un-member') return 'UN Member State';
  if (place.category === 'non-un-country') return 'Country (Non-UN)';
  return place.parent && place.parent !== 'Disputed'
    ? `Territory (${place.parent})`
    : 'Territory (Disputed)';
}
