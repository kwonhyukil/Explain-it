import { useAppContext } from "../appContext";
import InstructorDashboard from "./InstructorDashboard";

export default function InstructorPage() {
  const { state } = useAppContext();
  return <InstructorDashboard state={state} />;
}
