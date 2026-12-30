package app.fmaker.carro;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.car.app.CarAppService;
import androidx.car.app.Session;
import androidx.car.app.SessionInfo;
import androidx.car.app.validation.HostValidator;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/** A porta de entrada do Android Auto: ele chama este serviço quando a pessoa abre o app na tela do carro. */
public final class ServicoDoCarro extends CarAppService {

    private static final String CANAL = "viagem";

    /** Só o Android Auto de verdade pode abrir: a tela mostra onde a pessoa está e onde mora */
    @NonNull
    @Override
    public HostValidator createHostValidator() {
        if (BuildConfig.DEBUG) return HostValidator.ALLOW_ALL_HOSTS_VALIDATOR;
        return new HostValidator.Builder(getApplicationContext()).addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample).build();
    }

    @NonNull
    @Override
    public Session onCreateSession(@NonNull SessionInfo info) {
        return new SessaoDoCarro(this);
    }

    /**
     * Com o celular bloqueado, o Android só entrega a localização a um serviço que avisa na barra que está ligado.
     * Se ele recusar, o GPS ainda funciona para quem liberou a localização "o tempo todo".
     */
    void avisarQueUsaOGps() {
        if (!Localizacao.permitida(this)) return;
        NotificationManager avisos = getSystemService(NotificationManager.class);
        avisos.createNotificationChannel(new NotificationChannel(CANAL, "Viagem", NotificationManager.IMPORTANCE_LOW));
        PendingIntent abrir = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification aviso = new NotificationCompat.Builder(this, CANAL)
            .setSmallIcon(R.drawable.ic_seta_uma_cor)
            .setContentTitle("Aberto na tela do carro")
            .setContentText("Usando o GPS do celular.")
            .setContentIntent(abrir)
            .setOngoing(true)
            .build();
        try {
            ServiceCompat.startForeground(this, 1, aviso, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        } catch (RuntimeException recusado) {
            Log.w("Carro", "O Android não deixou manter o GPS ligado em segundo plano", recusado);
        }
    }

    void pararDeAvisar() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
    }
}
