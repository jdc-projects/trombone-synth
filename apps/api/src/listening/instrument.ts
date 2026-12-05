// Imported first by build-main.ts so a failed build is reported, as the listening pool's.
import { startReporting } from '../observability/reporting.ts';

startReporting('listening-pool');
