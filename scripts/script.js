//Logic Variables
const uploadLimit = 3; //IMAGE UPLOAD LIMIT
const uploadedImages = []; //UPLOADED IMAGES ARRAY (might not be needed still working out)


//Markup Variables
const imageInput = document.getElementById('imageInput'); //Link variable to html element
const uploadLimitTxt = document.getElementById('uploadLimitTxt');
const imageGrid = document.getElementById("image-grid");

//Upload Limit Handler
uploadLimitTxt.textContent = "Upload up to " + uploadLimit + " images";
function uploadHandler() {
    const currentAmt = imageGrid.querySelectorAll(".gridElement").length

    //Hidden input class
    if (currentAmt >= uploadLimit) {
        imageInput.classList.add("hidden");
    } else {
        imageInput.classList.remove("hidden");
    }
}   

//Event Listeners
imageInput.addEventListener('change', function(event) { //Event listener for image input
    const selectedFiles = event.target.files;

    for (let i = 0; i < selectedFiles.length; i++) { //loop to find if sleced is more than max limit
        const currentAmt = imageGrid.querySelectorAll(".gridElement").length
        if (currentAmt >= uploadLimit) {
            alert("Upload limit of " + uploadLimit + " images reached.");
            break;
        }
    }

    //UNFINISHED: Add code to display images, 

    uploadHandler();
}); //image input and limit function called
