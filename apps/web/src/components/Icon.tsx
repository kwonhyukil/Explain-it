import type { ComponentProps } from "react";
import {
  LayoutDashboard,
  BookOpen,
  ChartNoAxesCombined,
  History,
  Sparkles,
  ArrowRight,
  CircleCheck,
  TriangleAlert,
  Info,
  Pause,
  Play,
  RotateCcw,
  ChevronRight,
  Menu,
  X,
  Lightbulb,
  ShieldCheck,
  Target,
  Clock3,
  Layers3,
  ExternalLink,
  Search,
  Award,
  Trophy,
  Users,
  TrendingUp,
  Keyboard,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ALargeSmall,
  FolderKanban,
  FileText,
  Upload,
  Plus,
  Trash2,
  Pencil,
  Calendar,
  CheckSquare,
} from "lucide-react";

const icons = {
  grid: LayoutDashboard,
  book: BookOpen,
  chart: ChartNoAxesCombined,
  history: History,
  spark: Sparkles,
  arrow: ArrowRight,
  check: CircleCheck,
  alert: TriangleAlert,
  info: Info,
  pause: Pause,
  play: Play,
  reset: RotateCcw,
  chevron: ChevronRight,
  menu: Menu,
  close: X,
  light: Lightbulb,
  shield: ShieldCheck,
  target: Target,
  clock: Clock3,
  layers: Layers3,
  external: ExternalLink,
  search: Search,
  award: Award,
  trophy: Trophy,
  users: Users,
  trend: TrendingUp,
  keyboard: Keyboard,
  mic: Mic,
  micOff: MicOff,
  volume: Volume2,
  volumeOff: VolumeX,
  textSize: ALargeSmall,
  workspace: FolderKanban,
  fileText: FileText,
  upload: Upload,
  plus: Plus,
  trash: Trash2,
  edit: Pencil,
  calendar: Calendar,
  checkSquare: CheckSquare,
};

export type IconName = keyof typeof icons;

export function Icon({
  name,
  size = 20,
  ...props
}: Omit<ComponentProps<typeof Sparkles>, "size"> & {
  name: IconName;
  size?: number;
}) {
  const Component = icons[name];
  return (
    <Component size={size} strokeWidth={1.8} aria-hidden="true" {...props} />
  );
}
