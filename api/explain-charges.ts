import { handleExplainCharges } from './_lib/handlers.ts';
import { createVercelPostHandler } from './_lib/vercelAdapter.ts';

export const config = {
  maxDuration: 30,
};

export default createVercelPostHandler(handleExplainCharges);
