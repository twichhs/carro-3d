package app.fmaker.carro;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.InstallSourceInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import androidx.core.content.FileProvider;
import java.io.File;

/**
 * O Android Auto do celular só mostra o app que o Android registrou como instalado pela Play Store, a pedido do
 * instalador do sistema. Este app não está na loja, então ele abre esse instalador com o APK dele mesmo e declara a
 * origem. Vale até a próxima atualização. Quem aceita ou não é o Android de cada marca: em Samsung costuma funcionar por
 * aqui e falhar pelo cabo; em outras é o contrário (carro/instalar.sh).
 */
final class Origem {

    private static final String PLAY = "com.android.vending";

    private Origem() {}

    static boolean certa(Context c) {
        try {
            PackageManager apps = c.getPackageManager();
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return PLAY.equals(apps.getInstallerPackageName(c.getPackageName()));
            InstallSourceInfo origem = apps.getInstallSourceInfo(c.getPackageName());
            String pediu = origem.getInitiatingPackageName();
            return PLAY.equals(origem.getInstallingPackageName()) && pediu != null && (pediu.equals(PLAY) || pediu.endsWith(".packageinstaller"));
        } catch (PackageManager.NameNotFoundException impossivel) {
            return false;
        }
    }

    /** Quando esta instalação foi feita: muda a cada vez que o app se instala de novo */
    static long quando(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).lastUpdateTime;
        } catch (PackageManager.NameNotFoundException impossivel) {
            return 0;
        }
    }

    @SuppressWarnings("deprecation") // é a única ação do instalador que aceita dizer a origem
    static void corrigir(Activity tela) {
        Uri apk = FileProvider.getUriForFile(tela, tela.getPackageName() + ".instalador", new File(tela.getApplicationInfo().sourceDir));
        Intent pedido = new Intent(Intent.ACTION_INSTALL_PACKAGE)
            .setDataAndType(apk, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(Intent.EXTRA_INSTALLER_PACKAGE_NAME, PLAY)
            .putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
        // direto no instalador do sistema, para o celular não perguntar com qual app abrir
        for (ResolveInfo r : tela.getPackageManager().queryIntentActivities(pedido, PackageManager.MATCH_SYSTEM_ONLY)) {
            if (!r.activityInfo.packageName.contains("packageinstaller")) continue;
            pedido.setClassName(r.activityInfo.packageName, r.activityInfo.name);
            break;
        }
        tela.startActivity(pedido);
    }
}
