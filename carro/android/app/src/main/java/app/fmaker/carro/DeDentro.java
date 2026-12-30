package app.fmaker.carro;

import android.content.Context;
import android.webkit.WebResourceResponse;
import androidx.annotation.NonNull;
import androidx.webkit.WebViewAssetLoader;

/** Entrega à página do carro os arquivos que o Capacitor guardou no APK, na pasta "public" */
final class DeDentro implements WebViewAssetLoader.PathHandler {

    private final WebViewAssetLoader.AssetsPathHandler arquivos;

    DeDentro(Context contexto) {
        arquivos = new WebViewAssetLoader.AssetsPathHandler(contexto);
    }

    @Override
    public WebResourceResponse handle(@NonNull String caminho) {
        return arquivos.handle("public/" + caminho);
    }
}
