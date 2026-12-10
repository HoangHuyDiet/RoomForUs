// USB debug: map device port 8080 to the development computer with adb reverse.
const releaseApiUrl = '';

export const API_BASE_URL = __DEV__ ? 'http://127.0.0.1:8080' : releaseApiUrl;
