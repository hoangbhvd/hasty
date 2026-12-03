"use client";

import { Modal } from "@/components/modal";
import { ExternalPropertyForm, type ExternalDefaults } from "@/components/external-property-form";
import type { FacilityValues } from "@/components/shared-fields";
import { createExternalPropertyAction, updateExternalPropertyAction } from "@/app/(app)/broker/properties/actions";

export function AddExternalButton({ facilities, facilityId, label = "+ Thêm Homestay ngoài" }: { facilities?: ({ id: string; name: string } & FacilityValues)[]; facilityId?: string; label?: string }) {
  return (
    <Modal trigger={label} title="Thêm căn ngoài hệ thống">
      {(close) => <ExternalPropertyForm action={createExternalPropertyAction} onDone={close} facilities={facilities} facilityId={facilityId} />}
    </Modal>
  );
}

export function EditExternalButton({ id, defaults }: { id: string; defaults: ExternalDefaults }) {
  return (
    <Modal trigger="✏️ Sửa thông tin" title="Sửa homestay ngoài hệ thống">
      {(close) => <ExternalPropertyForm action={updateExternalPropertyAction.bind(null, id)} defaults={defaults} submitLabel="Lưu thay đổi" onDone={close} />}
    </Modal>
  );
}
