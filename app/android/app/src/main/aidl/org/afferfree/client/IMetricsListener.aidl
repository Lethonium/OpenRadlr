// AfferFree v0.3.0, Copyright (c) 2026 Anthony Doud. MIT, see assets/licenses/AfferFree.txt.
package org.afferfree.client;

import android.os.Bundle;

oneway interface IMetricsListener {
    void onMetrics(in Bundle sample);
    void onDisconnected();
}
