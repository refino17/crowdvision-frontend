import { useState } from "react";
import TablePanel from "../tables/TablePanel";
import Feedback from "../common/Feedback";
import OperationDialog from "./OperationDialog";
import DetailList from "./DetailList";
import { compactText } from "../../utils/display";
import { recordValue } from "../../utils/records";

export default function RecordTable({
  title, columns, rows, rowKey, scope, filters, feedback, refreshing, onRefresh, footer, detailFields = [],
}) {
  const [selection, select] = useState(null);
  const detail = selection?.row;
  const value = (column, row) => column.format ? column.format(row[column.key]) : recordValue(row[column.key]);

  return (
    <>
      <TablePanel title={title} onRefresh={onRefresh} refreshing={refreshing} className="record-panel"
        feedback={<div className="record-toolbar">
          <p className="record-scope">{scope}</p>
          {filters}
          {feedback && <Feedback tone={feedback.tone}>{feedback.text}</Feedback>}
        </div>}>
        <table className="record-table" aria-label={title}>
          <thead><tr>{columns.map((column) => <th key={column.key} scope="col" data-align={column.align}>{column.label}</th>)}</tr></thead>
          <tbody>{rows.map((row, index) => (
            <tr key={rowKey?.(row, index) ?? index}>
              {columns.map((column, i) => <td key={column.key} data-field={column.key} data-align={column.align}>
                {i === 0 ? <button type="button" className="ws-button record-inspect" data-variant="text"
                  aria-label={`Inspect record at ${value(column, row)}, row ${index + 1}`}
                  onClick={(event) => select({ row, trigger: event.currentTarget })}>{value(column, row)}</button>
                  : column.render ? column.render(row[column.key], row)
                    : column.key === "camera_profile" && typeof row.camera_profile === "string" && row.camera_profile.length > 28
                      ? compactText(row.camera_profile, 28) : value(column, row)}
              </td>)}
            </tr>
          ))}</tbody>
        </table>
      </TablePanel>
      {footer}
      {detail && <OperationDialog label="Record details" className="record-dialog" returnFocus={selection.trigger} onDismiss={() => select(null)}>
        <div className="record-dialog-head">
          <div><h2>Record details</h2><p className="record-scope">{title}</p></div>
          <button className="ws-button" data-dialog-focus type="button" onClick={() => select(null)}>Close details</button>
        </div>
        <DetailList entries={[...columns.map((column, index) => [column.label, index === 0 ? recordValue(detail[column.key]) : value(column, detail)]),
          ...detailFields.filter((column) => detail[column.key] != null && detail[column.key] !== "").map((column) => [column.label, value(column, detail)])]} />
      </OperationDialog>}
    </>
  );
}
