import Feedback from "../common/Feedback";

export default function InvestigationStatus({ data, subject }) {
  const { dataStatus, lastUpdated, refreshing } = data;
  return (
    <div role="status">
      {dataStatus === "loading" ? <Feedback>Loading {subject}…</Feedback>
        : refreshing ? <Feedback>Refreshing {subject}… {lastUpdated && `Last successful sync ${lastUpdated}.`}</Feedback>
        : dataStatus === "error" ? <Feedback tone="critical">
          {lastUpdated ? `Refresh failed. Showing ${subject} from the last successful sync at ${lastUpdated}.` : `Unable to load ${subject}.`}
        </Feedback> : null}
    </div>
  );
}

