import { handleReadMeter } from './_lib/handlers.ts';
import { createVercelPostHandler } from './_lib/vercelAdapter.ts';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '8mb',
    },
  },
  maxDuration: 45,
};

export default createVercelPostHandler(handleReadMeter);
