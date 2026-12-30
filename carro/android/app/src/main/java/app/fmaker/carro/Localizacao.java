package app.fmaker.carro;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.core.location.LocationListenerCompat;
import androidx.core.location.LocationManagerCompat;
import androidx.core.location.LocationRequestCompat;
import java.util.function.Consumer;

/** O GPS do celular para a tela do carro. No celular quem lê o GPS é a própria página. */
final class Localizacao {

    private final Context contexto;
    private final LocationManager sistema;
    private final Consumer<Location> aoLer;
    private LocationListener escuta;

    Localizacao(Context contexto, Consumer<Location> aoLer) {
        this.contexto = contexto;
        this.aoLer = aoLer;
        sistema = contexto.getSystemService(LocationManager.class);
    }

    static boolean permitida(Context c) {
        return tem(c, Manifest.permission.ACCESS_FINE_LOCATION);
    }

    /** Vale também com o app fechado e o celular bloqueado */
    static boolean sempre(Context c) {
        return permitida(c) && (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || tem(c, Manifest.permission.ACCESS_BACKGROUND_LOCATION));
    }

    private static boolean tem(Context c, String permissao) {
        return ContextCompat.checkSelfPermission(c, permissao) == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressLint("MissingPermission") // conferida na primeira linha
    void ligar() {
        if (escuta != null || !permitida(contexto)) return;
        String fonte = fonte();
        if (fonte == null) return;
        Location ultima = sistema.getLastKnownLocation(fonte);
        if (ultima != null) aoLer.accept(ultima);
        // esta forma aceita os métodos que o Android antigo exige
        LocationListenerCompat nova = aoLer::accept;
        escuta = nova;
        LocationRequestCompat pedido = new LocationRequestCompat.Builder(1000).setMinUpdateIntervalMillis(400).setQuality(LocationRequestCompat.QUALITY_HIGH_ACCURACY).build();
        LocationManagerCompat.requestLocationUpdates(sistema, fonte, pedido, nova, Looper.getMainLooper());
    }

    /** A fonte que junta GPS, Wi-Fi e sensores, quando o celular tem */
    private String fonte() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && sistema.hasProvider(LocationManager.FUSED_PROVIDER)) return LocationManager.FUSED_PROVIDER;
        return sistema.getAllProviders().contains(LocationManager.GPS_PROVIDER) ? LocationManager.GPS_PROVIDER : null;
    }

    void desligar() {
        if (escuta != null) sistema.removeUpdates(escuta);
        escuta = null;
    }
}
