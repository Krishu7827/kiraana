/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { initializeDatabase } from './src/database/database';

initializeDatabase().catch(error => {
  console.error('Failed to initialize the database', error);
});

AppRegistry.registerComponent(appName, () => App);
