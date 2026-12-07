import { supabase } from "./supabase";
import {
  createOccurrenceRetificationsData,
  type RetificationRpcClient,
} from "./occurrenceRetificationsData";

// RPCs server-side são o limite de confiança para leituras e mutações; o tipo
// estrutural mantém o núcleo independente do SDK e permite testes com cliente falso.
const data = createOccurrenceRetificationsData(supabase as unknown as RetificationRpcClient | null);

export const requestOccurrenceRetification = data.requestOccurrenceRetification;
export const approveOccurrenceRetification = data.approveOccurrenceRetification;
export const rejectOccurrenceRetification = data.rejectOccurrenceRetification;
export const getOccurrenceRetificationReadiness = data.getOccurrenceRetificationReadiness;
export const listOccurrenceRetifications = data.listOccurrenceRetifications;
export const getOccurrenceRetificationDetail = data.getOccurrenceRetificationDetail;

export {
  OccurrenceRetificationDataError,
  mapRetificationError,
} from "./occurrenceRetificationsData";
export type {
  CreateRetificationReceipt,
  RetificationDecisionReceipt,
  RetificationDataErrorCode,
  RetificationCursor,
  RetificationDetail,
  RetificationInvolvedSummary,
  RetificationListBucket,
  RetificationListItem,
  RetificationMineSummary,
  RetificationPage,
  RetificationReadiness,
} from "./occurrenceRetificationsData";
export type {
  CreateOccurrenceRetificationInput,
  CreateOccurrenceRetificationRpcInput,
  EditableRetificationField,
  OccurrenceRetificationDiffEntry,
  RetificationStatus,
} from "./occurrenceRetificationsDomain";
