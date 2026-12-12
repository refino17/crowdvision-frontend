import { badgeTone } from "../../utils/workspaceStatus";
import Status from "./Status";

export default function Badge({ value, type = "" }) {
  return <Status label={value} tone={badgeTone(type || value)} />;
}
