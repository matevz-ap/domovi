/** Only the Chart.js parts the trend line uses, so the lazily loaded chunk stays tree-shaken. */
import { Chart, LineController, LineElement, PointElement, LinearScale, CategoryScale, Filler, Tooltip } from "chart.js";

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Filler, Tooltip);

export { Chart };
