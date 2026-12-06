import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ConceptPoint = { name: string; value: number | null };
export type GapPoint = {
  name: string;
  self: number | null;
  evaluated: number | null;
};

type ChartsProps =
  | {
      kind: "overview";
      data: ConceptPoint[];
      valueLabel?: string;
    }
  | {
      kind: "concept";
      data: ConceptPoint[];
      valueLabel?: string;
    }
  | {
      kind: "gap";
      data: GapPoint[];
      selfLabel?: string;
      evaluatedLabel?: string;
    };

const GRID_STROKE = "#edf0f6";
const AXIS_TICK_MUTED = { fill: "#8c94a8", fontSize: 11 };
const AXIS_TICK_LIGHT = { fill: "#a2aabc", fontSize: 11 };
const AXIS_TICK_DARK = { fill: "#626b80", fontSize: 11 };
const PRIMARY_COLOR = "#7568f5";
const SELF_BAR_COLOR = "#c7c1ff";
const EVAL_BAR_COLOR = "#695cf2";

const DEFAULT_VALUE_LABEL = "최초 독립 설명";
const DEFAULT_SELF_LABEL = "자기평가";
const DEFAULT_EVALUATED_LABEL = "진단 점수";

function formatPercentValue(value: unknown): string {
  return value === null || value === undefined ? "—" : `${value}%`;
}

export default function Charts(props: ChartsProps) {
  if (props.kind === "overview") {
    const label = props.valueLabel ?? DEFAULT_VALUE_LABEL;
    return (
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={props.data}
          margin={{ top: 15, right: 12, left: -25, bottom: 0 }}
        >
          <defs>
            <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PRIMARY_COLOR} stopOpacity=".28" />
              <stop offset="100%" stopColor={PRIMARY_COLOR} stopOpacity=".01" />
            </linearGradient>
          </defs>
          <CartesianGrid
            vertical={false}
            stroke={GRID_STROKE}
            strokeDasharray="3 5"
          />
          <XAxis
            dataKey="name"
            axisLine={false}
            tickLine={false}
            tick={AXIS_TICK_MUTED}
          />
          <YAxis
            domain={[0, 100]}
            axisLine={false}
            tickLine={false}
            tick={AXIS_TICK_LIGHT}
          />
          <Tooltip
            formatter={(value) => [formatPercentValue(value), label]}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke={PRIMARY_COLOR}
            strokeWidth={3}
            fill="url(#area)"
            dot={{
              fill: PRIMARY_COLOR,
              stroke: "white",
              strokeWidth: 3,
              r: 5,
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    );
  }

  if (props.kind === "concept") {
    const label = props.valueLabel ?? DEFAULT_VALUE_LABEL;
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={props.data}
          layout="vertical"
          margin={{ top: 10, right: 20, left: 25, bottom: 10 }}
        >
          <CartesianGrid
            horizontal={false}
            stroke={GRID_STROKE}
            strokeDasharray="3 5"
          />
          <XAxis
            type="number"
            domain={[0, 100]}
            axisLine={false}
            tickLine={false}
            tick={AXIS_TICK_LIGHT}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={105}
            axisLine={false}
            tickLine={false}
            tick={AXIS_TICK_DARK}
          />
          <Tooltip
            formatter={(value) => [formatPercentValue(value), label]}
          />
          <Bar
            dataKey="value"
            fill={PRIMARY_COLOR}
            radius={[0, 6, 6, 0]}
            barSize={20}
          />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  const selfLabel = props.selfLabel ?? DEFAULT_SELF_LABEL;
  const evaluatedLabel = props.evaluatedLabel ?? DEFAULT_EVALUATED_LABEL;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={props.data}
        margin={{ top: 10, right: 12, left: -20, bottom: 10 }}
      >
        <CartesianGrid
          vertical={false}
          stroke={GRID_STROKE}
          strokeDasharray="3 5"
        />
        <XAxis
          dataKey="name"
          axisLine={false}
          tickLine={false}
          tick={AXIS_TICK_MUTED}
        />
        <YAxis
          domain={[0, 100]}
          axisLine={false}
          tickLine={false}
          tick={AXIS_TICK_LIGHT}
        />
        <Tooltip
          formatter={(value, name) => [
            formatPercentValue(value),
            name === "self" ? selfLabel : evaluatedLabel,
          ]}
        />
        <Bar
          dataKey="self"
          fill={SELF_BAR_COLOR}
          radius={[5, 5, 0, 0]}
          barSize={17}
        />
        <Bar
          dataKey="evaluated"
          fill={EVAL_BAR_COLOR}
          radius={[5, 5, 0, 0]}
          barSize={17}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
