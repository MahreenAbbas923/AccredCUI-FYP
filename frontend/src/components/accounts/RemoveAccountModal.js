"use client";

import { useState } from "react";
import { apiRequest, useApiData } from "../../lib/api";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Checkbox, SelectInput } from "../ui/FormField";
import { Modal } from "../ui/Modal";

export function RemoveAccountModal({ roleKey, page, policy, row, onClose, onRemoved }) {
  const { data: impact } = useApiData(policy.hasPosition ? `/accounts/${roleKey}/${row.id}/removal-impact` : null);
  const [confirmed, setConfirmed] = useState(false);
  const [transferToUserId, setTransferToUserId] = useState("");
  const [error, setError] = useState(null);
  const [removing, setRemoving] = useState(false);

  const needsTransfer = (impact?.openTasks ?? 0) > 0;

  async function handleRemove() {
    setRemoving(true);
    setError(null);
    try {
      await apiRequest(`/accounts/${roleKey}/${row.id}`, { method: "DELETE", body: transferToUserId ? { transferToUserId } : {} });
      onRemoved();
    } catch (requestError) {
      setError(requestError.fields?.transferToUserId ?? requestError.message);
      setRemoving(false);
    }
  }

  return (
    <Modal
      title={`${page.removeLabel} ${policy.label}`}
      subtitle={row.user.fullName}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleRemove} disabled={!confirmed || (needsTransfer && !transferToUserId)} loading={removing}>
            {page.removeLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Alert tone="warning">{page.removeConsequence(row)}</Alert>
        {needsTransfer && (
          <SelectInput
            label={`Move ${impact.openTasks} open tasks to`}
            required
            placeholder="Select an active member"
            options={impact.transferTargets.map((target) => ({ value: target.id, label: target.fullName }))}
            value={transferToUserId}
            onChange={(event) => setTransferToUserId(event.target.value)}
            hint="Open tasks move with their deadlines unchanged"
          />
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <Checkbox label="I understand what will happen." checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      </div>
    </Modal>
  );
}
