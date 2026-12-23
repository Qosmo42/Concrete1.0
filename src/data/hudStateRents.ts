/**
 * Cited statewide HUD Fair Market Rent benchmarks, FY2027.
 *
 * Source: HUD Office of Policy Development and Research — Fair Market Rents.
 * Each statewide value is a transparent simple average of the county-level
 * HUD FMR areas in that state, because HUD publishes FMRs by area rather
 * than an official statewide aggregate.
 */
export type HUDStateRent = {
  stateCode: string
  stateName: string
  studio: number
  oneBed: number
  twoBed: number
  threeBed: number
  year: 2027
}
export const HUD_FMR_CITATION = 'HUD Office of Policy Development and Research, Fair Market Rents, FY2027'
export const HUD_FMR_URL = 'https://www.huduser.gov/portal/datasets/fmr.html'
export const HUD_STATE_RENTS: HUDStateRent[] = [
  { stateCode: 'AK', stateName: 'Alaska', studio: 1115, oneBed: 1250, twoBed: 1512, threeBed: 1995, year: 2027 },
  { stateCode: 'AL', stateName: 'Alabama', studio: 819, oneBed: 866, twoBed: 1041, threeBed: 1342, year: 2027 },
  { stateCode: 'AR', stateName: 'Arkansas', studio: 712, oneBed: 774, twoBed: 963, threeBed: 1258, year: 2027 },
  { stateCode: 'AZ', stateName: 'Arizona', studio: 982, oneBed: 1065, twoBed: 1318, threeBed: 1744, year: 2027 },
  { stateCode: 'CA', stateName: 'California', studio: 1536, oneBed: 1665, twoBed: 2072, threeBed: 2772, year: 2027 },
  { stateCode: 'CO', stateName: 'Colorado', studio: 1174, oneBed: 1262, twoBed: 1552, threeBed: 2024, year: 2027 },
  { stateCode: 'CT', stateName: 'Connecticut', studio: 1365, oneBed: 1569, twoBed: 1928, threeBed: 2379, year: 2027 },
  { stateCode: 'DC', stateName: 'District of Columbia', studio: 2111, oneBed: 2204, twoBed: 2438, threeBed: 3107, year: 2027 },
  { stateCode: 'DE', stateName: 'Delaware', studio: 1288, oneBed: 1333, twoBed: 1662, threeBed: 2101, year: 2027 },
  { stateCode: 'FL', stateName: 'Florida', studio: 1220, oneBed: 1295, twoBed: 1515, threeBed: 1943, year: 2027 },
  { stateCode: 'GA', stateName: 'Georgia', studio: 989, oneBed: 1033, twoBed: 1209, threeBed: 1522, year: 2027 },
  { stateCode: 'HI', stateName: 'Hawaii', studio: 1702, oneBed: 1797, twoBed: 2342, threeBed: 3002, year: 2027 },
  { stateCode: 'IA', stateName: 'Iowa', studio: 749, oneBed: 802, twoBed: 1001, threeBed: 1302, year: 2027 },
  { stateCode: 'ID', stateName: 'Idaho', studio: 932, oneBed: 975, twoBed: 1188, threeBed: 1633, year: 2027 },
  { stateCode: 'IL', stateName: 'Illinois', studio: 812, oneBed: 887, twoBed: 1103, threeBed: 1418, year: 2027 },
  { stateCode: 'IN', stateName: 'Indiana', studio: 883, oneBed: 936, twoBed: 1160, threeBed: 1462, year: 2027 },
  { stateCode: 'KS', stateName: 'Kansas', studio: 769, oneBed: 826, twoBed: 1033, threeBed: 1333, year: 2027 },
  { stateCode: 'KY', stateName: 'Kentucky', studio: 755, oneBed: 842, twoBed: 1033, threeBed: 1335, year: 2027 },
  { stateCode: 'LA', stateName: 'Louisiana', studio: 795, oneBed: 865, twoBed: 1044, threeBed: 1348, year: 2027 },
  { stateCode: 'MA', stateName: 'Massachusetts', studio: 1775, oneBed: 1886, twoBed: 2369, threeBed: 2929, year: 2027 },
  { stateCode: 'MD', stateName: 'Maryland', studio: 1375, oneBed: 1466, twoBed: 1731, threeBed: 2221, year: 2027 },
  { stateCode: 'ME', stateName: 'Maine', studio: 1165, oneBed: 1249, twoBed: 1573, threeBed: 2053, year: 2027 },
  { stateCode: 'MI', stateName: 'Michigan', studio: 852, oneBed: 928, twoBed: 1156, threeBed: 1464, year: 2027 },
  { stateCode: 'MN', stateName: 'Minnesota', studio: 845, oneBed: 938, twoBed: 1166, threeBed: 1529, year: 2027 },
  { stateCode: 'MO', stateName: 'Missouri', studio: 798, oneBed: 848, twoBed: 1057, threeBed: 1376, year: 2027 },
  { stateCode: 'MS', stateName: 'Mississippi', studio: 799, oneBed: 834, twoBed: 984, threeBed: 1240, year: 2027 },
  { stateCode: 'MT', stateName: 'Montana', studio: 1007, oneBed: 1086, twoBed: 1340, threeBed: 1807, year: 2027 },
  { stateCode: 'NC', stateName: 'North Carolina', studio: 999, oneBed: 1047, twoBed: 1230, threeBed: 1577, year: 2027 },
  { stateCode: 'ND', stateName: 'North Dakota', studio: 859, oneBed: 884, twoBed: 1088, threeBed: 1461, year: 2027 },
  { stateCode: 'NE', stateName: 'Nebraska', studio: 778, oneBed: 844, twoBed: 1058, threeBed: 1348, year: 2027 },
  { stateCode: 'NH', stateName: 'New Hampshire', studio: 1417, oneBed: 1524, twoBed: 1959, threeBed: 2487, year: 2027 },
  { stateCode: 'NJ', stateName: 'New Jersey', studio: 1660, oneBed: 1810, twoBed: 2185, threeBed: 2703, year: 2027 },
  { stateCode: 'NM', stateName: 'New Mexico', studio: 869, oneBed: 944, twoBed: 1155, threeBed: 1531, year: 2027 },
  { stateCode: 'NV', stateName: 'Nevada', studio: 1024, oneBed: 1085, twoBed: 1366, threeBed: 1847, year: 2027 },
  { stateCode: 'NY', stateName: 'New York', studio: 1217, oneBed: 1322, twoBed: 1588, threeBed: 1986, year: 2027 },
  { stateCode: 'OH', stateName: 'Ohio', studio: 856, oneBed: 915, twoBed: 1137, threeBed: 1438, year: 2027 },
  { stateCode: 'OK', stateName: 'Oklahoma', studio: 744, oneBed: 783, twoBed: 983, threeBed: 1284, year: 2027 },
  { stateCode: 'OR', stateName: 'Oregon', studio: 1039, oneBed: 1127, twoBed: 1402, threeBed: 1924, year: 2027 },
  { stateCode: 'PA', stateName: 'Pennsylvania', studio: 941, oneBed: 1035, twoBed: 1271, threeBed: 1632, year: 2027 },
  { stateCode: 'RI', stateName: 'Rhode Island', studio: 1487, oneBed: 1552, twoBed: 1962, threeBed: 2452, year: 2027 },
  { stateCode: 'SC', stateName: 'South Carolina', studio: 935, oneBed: 1001, twoBed: 1163, threeBed: 1447, year: 2027 },
  { stateCode: 'SD', stateName: 'South Dakota', studio: 776, oneBed: 875, twoBed: 1099, threeBed: 1436, year: 2027 },
  { stateCode: 'TN', stateName: 'Tennessee', studio: 928, oneBed: 976, twoBed: 1176, threeBed: 1504, year: 2027 },
  { stateCode: 'TX', stateName: 'Texas', studio: 908, oneBed: 960, twoBed: 1184, threeBed: 1533, year: 2027 },
  { stateCode: 'UT', stateName: 'Utah', studio: 984, oneBed: 1057, twoBed: 1291, threeBed: 1712, year: 2027 },
  { stateCode: 'VA', stateName: 'Virginia', studio: 1169, oneBed: 1217, twoBed: 1398, threeBed: 1822, year: 2027 },
  { stateCode: 'VT', stateName: 'Vermont', studio: 1241, oneBed: 1352, twoBed: 1650, threeBed: 2114, year: 2027 },
  { stateCode: 'WA', stateName: 'Washington', studio: 1133, oneBed: 1237, twoBed: 1540, threeBed: 2094, year: 2027 },
  { stateCode: 'WI', stateName: 'Wisconsin', studio: 835, oneBed: 902, twoBed: 1131, threeBed: 1446, year: 2027 },
  { stateCode: 'WV', stateName: 'West Virginia', studio: 749, oneBed: 812, twoBed: 998, threeBed: 1291, year: 2027 },
  { stateCode: 'WY', stateName: 'Wyoming', studio: 812, oneBed: 848, twoBed: 1076, threeBed: 1441, year: 2027 },
]

export function hudStateRentFor(stateCodeOrName: string | undefined | null): HUDStateRent | undefined {
  if (!stateCodeOrName) return undefined
  const needle = stateCodeOrName.trim().toLowerCase()
  return HUD_STATE_RENTS.find(row => row.stateCode.toLowerCase() === needle || row.stateName.toLowerCase() === needle)
}
