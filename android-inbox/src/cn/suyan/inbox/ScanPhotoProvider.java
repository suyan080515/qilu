package cn.suyan.inbox;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

public final class ScanPhotoProvider extends ContentProvider {
    @Override public boolean onCreate() {
        File folder=new File(getContext().getCacheDir(),"scan-photos");
        File[] expired=folder.listFiles(file->System.currentTimeMillis()-file.lastModified()>24*60*60*1000L);
        if(expired!=null)for(File file:expired)file.delete();
        return true;
    }

    static File photo(Context context,Uri uri) {
        String name=uri.getLastPathSegment();
        if(!"content".equals(uri.getScheme())||!(context.getPackageName()+".photo").equals(uri.getAuthority())
            ||uri.getPathSegments().size()!=1||name==null||!name.matches("[a-f0-9-]{36}\\.jpg"))
            throw new IllegalArgumentException("Invalid scan photo");
        File folder=new File(context.getCacheDir(),"scan-photos");
        folder.mkdirs();
        return new File(folder,name);
    }

    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(photo(getContext(),uri),ParcelFileDescriptor.parseMode(mode));
    }

    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] args,String order) {
        File file=photo(getContext(),uri);
        String[] columns=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
        MatrixCursor cursor=new MatrixCursor(columns,1);
        MatrixCursor.RowBuilder row=cursor.newRow();
        for(String column:columns)row.add(OpenableColumns.DISPLAY_NAME.equals(column)?file.getName():
            OpenableColumns.SIZE.equals(column)?file.length():null);
        return cursor;
    }

    @Override public String getType(Uri uri) {return "image/jpeg";}
    @Override public Uri insert(Uri uri,ContentValues values) {throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues values,String selection,String[] args) {throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String selection,String[] args) {throw new UnsupportedOperationException();}
}
