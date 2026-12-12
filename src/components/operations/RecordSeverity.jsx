import Status from "../common/Status";
import { recordTone, recordValue } from "../../utils/records";

export default function RecordSeverity({ kind, value }) {
  return <Status label={recordValue(value)} tone={recordTone(kind, value)} />;
}
