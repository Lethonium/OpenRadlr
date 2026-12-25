// Made by tools/bay-lane.mjs (`make bay-lane`), do not edit: what the crossing needs to know of the land around it.
/** The lane's walls where the ground was cut or falls away: side, from and to in metres from the fork. */
export const LANE_WALLS = [[-1,656.13,677.11],[-1,704.09,719.07],[-1,772.02,795],[-1,831.97,854.94],[-1,871.93,894.91],[-1,941.86,972.83],[-1,1031.78,1042.77],[-1,1069.74,1098.71],[-1,1131.64,1150.6],[-1,1165.58,1184.57],[-1,1361.4,1372.39],[-1,1429.34,1440.33],[-1,1503.26,1516.26],[-1,1593.18,1610.17],[1,720.07,745.05],[1,754.04,765.03],[1,811.99,826.97],[1,839.96,850.95],[1,853.95,868.93],[1,907.89,930.87],[1,979.82,1010.8],[1,1085.72,1098.71],[1,1161.59,1180.57],[1,1201.56,1212.55],[1,1371.4,1384.38],[1,1457.31,1470.3],[1,1489.27,1502.27]];
/** So far behind the fork (m) the road lies on the climb's own ground, and its height there at each place of the crossing's line. */
export const JOINED = 30;
export const JOIN_Y = [30.13,30.27,30.39,30.5,30.6,30.69,30.78,30.73,30.43,30.28,30.08,29.94,29.83,29.72,29.6];
