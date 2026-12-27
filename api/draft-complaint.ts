import { handleDraftComplaint } from './_lib/handlers.ts';
import { createVercelPostHandler } from './_lib/vercelAdapter.ts';

export const config = {
  maxDuration: 45,
};

export default createVercelPostHandler(handleDraftComplaint);
