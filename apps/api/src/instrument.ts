// Imported first by main.ts so startup failures are reported too.
import { startReporting } from './observability/reporting.ts';

startReporting('api');
