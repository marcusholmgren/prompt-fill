<script lang="ts" module>
  import i_add from '@material-symbols/svg-400/outlined/add.svg?raw';
  import i_bookmark_add from '@material-symbols/svg-400/outlined/bookmark_add.svg?raw';
  import i_check from '@material-symbols/svg-400/outlined/check.svg?raw';
  import i_check_circle from '@material-symbols/svg-400/outlined/check_circle.svg?raw';
  import i_close from '@material-symbols/svg-400/outlined/close.svg?raw';
  import i_content_copy from '@material-symbols/svg-400/outlined/content_copy.svg?raw';
  import i_database from '@material-symbols/svg-400/outlined/database.svg?raw';
  import i_data_object from '@material-symbols/svg-400/outlined/data_object.svg?raw';
  import i_dataset from '@material-symbols/svg-400/outlined/dataset.svg?raw';
  import i_delete from '@material-symbols/svg-400/outlined/delete.svg?raw';
  import i_description from '@material-symbols/svg-400/outlined/description.svg?raw';
  import i_download from '@material-symbols/svg-400/outlined/download.svg?raw';
  import i_edit from '@material-symbols/svg-400/outlined/edit.svg?raw';
  import i_edit_note from '@material-symbols/svg-400/outlined/edit_note.svg?raw';
  import i_error from '@material-symbols/svg-400/outlined/error.svg?raw';
  import i_folder_open from '@material-symbols/svg-400/outlined/folder_open.svg?raw';
  import i_help from '@material-symbols/svg-400/outlined/help.svg?raw';
  import i_history from '@material-symbols/svg-400/outlined/history.svg?raw';
  import i_info from '@material-symbols/svg-400/outlined/info.svg?raw';
  import i_library_books from '@material-symbols/svg-400/outlined/library_books.svg?raw';
  import i_menu from '@material-symbols/svg-400/outlined/menu.svg?raw';
  import i_open_in_new from '@material-symbols/svg-400/outlined/open_in_new.svg?raw';
  import i_pause_circle from '@material-symbols/svg-400/outlined/pause_circle.svg?raw';
  import i_person from '@material-symbols/svg-400/outlined/person.svg?raw';
  import i_preview from '@material-symbols/svg-400/outlined/preview.svg?raw';
  import i_search from '@material-symbols/svg-400/outlined/search.svg?raw';
  import i_search_off from '@material-symbols/svg-400/outlined/search_off.svg?raw';
  import i_settings from '@material-symbols/svg-400/outlined/settings.svg?raw';
  import i_terminal from '@material-symbols/svg-400/outlined/terminal.svg?raw';
  import i_tune from '@material-symbols/svg-400/outlined/tune.svg?raw';
  import i_undo from '@material-symbols/svg-400/outlined/undo.svg?raw';
  import i_upload from '@material-symbols/svg-400/outlined/upload.svg?raw';
  import i_upload_file from '@material-symbols/svg-400/outlined/upload_file.svg?raw';
  import i_warning from '@material-symbols/svg-400/outlined/warning.svg?raw';

  const ICONS = {
    add: i_add,
    bookmark_add: i_bookmark_add,
    check: i_check,
    check_circle: i_check_circle,
    close: i_close,
    content_copy: i_content_copy,
    database: i_database,
    data_object: i_data_object,
    dataset: i_dataset,
    delete: i_delete,
    description: i_description,
    download: i_download,
    edit: i_edit,
    edit_note: i_edit_note,
    error: i_error,
    folder_open: i_folder_open,
    help: i_help,
    history: i_history,
    info: i_info,
    library_books: i_library_books,
    menu: i_menu,
    open_in_new: i_open_in_new,
    pause_circle: i_pause_circle,
    person: i_person,
    preview: i_preview,
    search: i_search,
    search_off: i_search_off,
    settings: i_settings,
    terminal: i_terminal,
    tune: i_tune,
    undo: i_undo,
    upload: i_upload,
    upload_file: i_upload_file,
    warning: i_warning,
  } as const;

  export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
  interface Props {
    name: IconName;
    class?: string;
  }

  let { name, class: className = '' }: Props = $props();
</script>

<!-- Inline SVG icon: works offline, sizes with font-size (1em), and adds no copyable text. -->
<span class="icon {className}" aria-hidden="true">{@html ICONS[name]}</span>
