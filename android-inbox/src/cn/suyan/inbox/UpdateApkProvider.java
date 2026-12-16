package cn.suyan.inbox;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/** Only the installer receives a temporary, read-only grant for one APK. */
public final class UpdateApkProvider extends ContentProvider {
    static final String AUTHORITY="cn.suyan.inbox.update";
    static final String TYPE="application/vnd.android.package-archive";

    static File resolve(File cache,String name) throws IOException {
        if(name==null||!name.matches("qilu-[A-Za-z0-9._-]{1,32}\\.apk"))throw new FileNotFoundException();
        File directory=new File(cache.getCanonicalFile(),"updates");
        File file=new File(directory,name);
        if(!file.equals(file.getCanonicalFile()))throw new FileNotFoundException();
        return file;
    }

    private File resolve(Uri uri) throws FileNotFoundException {
        if(!"content".equals(uri.getScheme())||!AUTHORITY.equals(uri.getAuthority())
                ||uri.getQuery()!=null||uri.getFragment()!=null||uri.getPathSegments().size()!=1
                ||!("/"+uri.getLastPathSegment()).equals(uri.getEncodedPath()))throw new FileNotFoundException();
        try {return resolve(getContext().getCacheDir(),uri.getLastPathSegment());}
        catch(IOException invalid){throw new FileNotFoundException();}
    }

    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){return TYPE;}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        if(!"r".equals(mode))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(resolve(uri),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sortOrder) {
        File file;
        try {file=resolve(uri);}catch(FileNotFoundException invalid){return null;}
        String[] names=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
        MatrixCursor result=new MatrixCursor(names,1);
        MatrixCursor.RowBuilder row=result.newRow();
        for(String column:names)row.add(OpenableColumns.DISPLAY_NAME.equals(column)?file.getName():
            OpenableColumns.SIZE.equals(column)?file.length():null);
        return result;
    }
    @Override public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues values,String where,String[] args){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String where,String[] args){throw new UnsupportedOperationException();}
}
