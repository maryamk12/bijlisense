import { handleDecodeBill } from './_lib/handlers.ts';
import { createVercelPostHandler } from './_lib/vercelAdapter.ts';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '8mb',
    },
  },
  maxDuration: 60,
};

export default createVercelPostHandler(handleDecodeBill);
